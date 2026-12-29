import "server-only";
import { randomUUID } from "node:crypto";

import type {
  AutomationKind,
  AutomationLogEntry,
  AutomationPreview,
  AutomationRunResult,
  AutomationSettings,
  CampaignRecipient,
  MailerContact,
  MailerData,
  MailerEvent,
  MailerSender,
} from "@/types/mailer";
import type { Transaction } from "firebase-admin/firestore";

import type { EmailConfigView } from "@/types/mailer-email-config";
import {
  applyAutomationTokens,
  AUTOMATION_SEND_HOUR,
  AUTOMATION_TIMEZONE,
  automationSettingsOf,
  forgetDay,
  hourIn,
  sampleAutomationTokens,
  isValidCalendarDate,
  logEntryFor,
  mergeLog,
  planAutomations,
  todayIn,
  type AutomationJob,
} from "@/lib/mailer/automations";
import { contactDisplayName } from "@/lib/mailer/email";
import { resolveAudience } from "@/lib/mailer/audience";
import { createDemoData } from "@/lib/mailer/seed";
import { tokenValuesFor } from "@/lib/mailer/tokens";
import { renderEmail } from "@/lib/mailer/email-html";
import { canSendWith } from "@/lib/mailer/email-config/status";
import { LocalStorageMailerRepository, MAILER_STORAGE_KEY, memoryStore } from "@/features/mailer/repository/local-storage-repository";
import { MailerError } from "@/features/mailer/repository/types";
import { mailerFirestore, MailerFirestoreSetupError, mailerTenantDoc } from "@/services/mailer-firestore";
import { getMailerEntitlement, recordMailerEmails, requireMailerSend } from "@/services/mailer/subscription";
import { EmailConfigError, listEmailConfigs, loadTransportForConfig, type ConfigTransport } from "@/services/mailer-email-config/store";
import { EmailDeliveryError, type EmailTransport, type OutgoingEmail } from "@/services/mailer-email-config/transport";
import { createUnsubscribeToken, verifyUnsubscribeToken } from "@/services/mailer/unsubscribe-token";
import { planCheckoutReady, planPayments } from "@/services/mailer/plan-orders";
import { aiUsed, planLimitsOn, planOf, planRecord, emailsUsed, releaseEmails, reserveEmails, reserveEmailsIn, type Reservation } from "@/services/mailer/plan-usage";
import { contactLimitMessage, currentPlan, usageMonth, type MailerPlanUsage } from "@/lib/mailer/plans";
import { addOptOut, erasePersonFrom, expireOldData, exportPersonFrom, findPerson, retentionCutoff, syncOptOuts, type EraseResult, type PersonExport } from "@/lib/mailer/privacy";
import { pauseMessage, totalsOf } from "@/lib/mailer/sending-health";
import { sendingHealth } from "@/services/mailer/shared-health";
import { erasePersonFromLogs, expireLogs, exportPersonFromLogs } from "@/services/mailer/person-data";
import { ownLogoPath, removeMailerLogo } from "@/services/mailer/brand-logo";
import { ownContactPhotoPath, removeContactPhoto } from "@/services/mailer/contact-photo";
import { brandOf, cleanBrandInput } from "@/lib/mailer/brand";
import { ANNOUNCEMENT_KINDS, announcementEmailFor, defaultAnnouncementSchedule, isAnnouncementKind, sampleAnnouncementGroup } from "@/lib/mailer/announcements";
import { isValidEmail } from "@/lib/mailer/email";
import { forgetAnnouncementsOn, previewAnnouncementsLive, runAnnouncementsLive, type AnnouncementDeps } from "@/services/mailer/live-announcements";
import { AUTOMATION_KINDS } from "@/types/mailer";

/**
 * Live Event Mailer: contacts, lists, templates and campaigns in Firestore
 * (one document per company: mailerTenants/{tenantId}/mailer/data), and
 * campaigns sent for real through the company's own verified Email
 * Configuration.
 *
 * The data rules are the same code mock mode runs
 * (LocalStorageMailerRepository) — here it works on a copy of the Firestore
 * document inside a transaction, so validation can't drift between modes.
 *
 * Callers resolve `tenantId` server-side (the signed-in account, or the
 * dev preview's pretend company) — never from the browser.
 */

/** Firestore's limit is 1 MiB per document; stop well before it. */
const MAX_DATA_BYTES = 900_000;
/** One send runs inside one request, so keep a campaign to a size that finishes. */
export const MAX_LIVE_RECIPIENTS = 300;
/** Gap between messages, so providers don't throttle or flag the burst. */
const SEND_GAP_MS = 300;
const RETRY_DELAY_MS = 2_000;
const PROGRESS_EVERY = 10;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function dataRef(tenantId: string) {
  return mailerTenantDoc(tenantId).collection("mailer").doc("data");
}

/** A new company starts with the built-in templates and sample events, but no demo people. */
function startingData(): MailerData {
  const demo = createDemoData({ newId: randomUUID });
  return { ...demo, contacts: [], lists: [], campaigns: [] };
}

function parseData(json: unknown): MailerData {
  if (typeof json === "string") {
    try {
      const parsed = JSON.parse(json) as MailerData;
      if (parsed?.version === 1 && Array.isArray(parsed.contacts) && Array.isArray(parsed.campaigns)) return parsed;
    } catch {
      // fall through
    }
  }
  throw new MailerError("The saved Mailer data couldn't be read.");
}

/** Firestore/setup failures become short messages; MailerErrors pass through. */
export async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof MailerError) throw err;
    if (err instanceof EmailConfigError) throw new MailerError(err.message);
    if (err instanceof MailerFirestoreSetupError) throw new MailerError(err.message);
    console.error("[mailer] live data operation failed", { code: (err as { code?: unknown }).code, name: (err as Error)?.name });
    throw new MailerError("Couldn't reach the Mailer database. Please try again.");
  }
}

/**
 * Reads the company's Mailer data, lets `mutate` change it, and writes it
 * back — atomically (a Firestore transaction, retried on conflicts, so
 * `mutate` must not have side effects outside `data` and `tx`; anything it
 * does with `tx` must read before it writes).
 */
export async function withMailerData<T>(tenantId: string, mutate: (data: MailerData, tx: Transaction) => T | Promise<T>, options: { create?: boolean } = {}): Promise<T> {
  const create = options.create ?? true;
  const ref = dataRef(tenantId);
  return mailerFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const before = snap.exists ? String(snap.get("json")) : null;
    const data = before ? parseData(before) : startingData();
    const result = await mutate(data, tx);
    const after = JSON.stringify(data);
    if (after !== before && (snap.exists || create)) {
      if (after.length > MAX_DATA_BYTES) {
        throw new MailerError("The Mailer is full — delete old campaigns or contacts you no longer need, then try again.");
      }
      tx.set(ref, { json: after, updatedAt: new Date().toISOString() });
    }
    return result;
  });
}

// --- the repository methods ---------------------------------------------

const REPOSITORY_METHODS = new Set([
  "load",
  "listEvents",
  "saveContact",
  "importContacts",
  "addDoNotEmail",
  "setPublicPosts",
  "setRetention",
  "saveList",
  "deleteList",
  "saveTemplate",
  "deleteTemplate",
  "saveCampaign",
  "deleteCampaign",
  "saveAutomationSettings",
]);

/** Runs one MailerRepository method against the company's Firestore data. */
export async function runMailerMethod(tenantId: string, method: string, args: unknown[]): Promise<unknown> {
  if (!Array.isArray(args) || args.length > 2) throw new MailerError("That request isn't valid.");
  if (method === "listSenders") return listSenders(tenantId);
  if (method === "resetDemoData") throw new MailerError("Demo data is only available in mock mode.");
  if (method === "saveBrandSettings") return saveBrandSettingsLive(tenantId, args[0]);
  if (method === "planUsage") return planUsageLive(tenantId);
  if (method === "deleteContact" || method === "erasePerson") return erasePersonLive(tenantId, method, args[0], args[1]);
  if (method === "exportPerson") return exportPersonLive(tenantId, args[0]);
  if (!REPOSITORY_METHODS.has(method)) throw new MailerError("That request isn't valid.");
  if (method === "saveContact") return saveContactLive(tenantId, args);
  if (method === "importContacts") return runContactMethod(tenantId, method, [stripPhotos(args[0]), args[1]]);
  return runRepositoryMethod(tenantId, method, args);
}

/** CSV imports never carry photos (they're added one at a time from the form or the dashboard). */
function stripPhotos(inputs: unknown): unknown {
  if (!Array.isArray(inputs)) return inputs;
  return inputs.map((i) => (i && typeof i === "object" ? { ...(i as Record<string, unknown>), photoUrl: undefined } : i));
}

/**
 * saveContact in live mode: a photo must be this company's own Storage
 * upload (services/mailer/contact-photo.ts) — never an inline image, which
 * would bloat the Firestore document. A replaced or removed photo is deleted.
 */
async function saveContactLive(tenantId: string, args: unknown[]): Promise<unknown> {
  const input = args[0] as { photoUrl?: unknown } | null | undefined;
  const id = typeof args[1] === "string" ? args[1] : undefined;
  const photoUrl = input && typeof input === "object" ? input.photoUrl : undefined;
  if (typeof photoUrl === "string" && photoUrl !== "" && !ownContactPhotoPath(tenantId, photoUrl)) {
    throw new MailerError("That photo couldn't be saved — upload it again.");
  }
  const seen: { previous: string | null } = { previous: null };
  const saved = await runContactMethod(tenantId, "saveContact", args, (data) => {
    seen.previous = id ? (data.contacts.find((c) => c.id === id)?.photoUrl ?? null) : null;
  });
  const next = (saved as { photoUrl?: string | null } | null)?.photoUrl ?? null;
  const oldPath = seen.previous && seen.previous !== next ? ownContactPhotoPath(tenantId, seen.previous) : null;
  if (oldPath) await removeContactPhoto(oldPath);
  return saved;
}

/**
 * Adding contacts is capped by the plan (lib/mailer/plans.ts): the method runs,
 * and if the address book grew past the limit the transaction is abandoned, so
 * nothing is saved. Editing existing contacts is always allowed.
 */
async function runContactMethod(tenantId: string, method: string, args: unknown[], before?: (data: MailerData) => void): Promise<unknown> {
  const ent = await guard(() => getMailerEntitlement(tenantId));
  if (ent.state === "unlimited") return runRepositoryMethod(tenantId, method, args, before);
  const cap = ent.state === "expired" ? 0 : ent.limits!.contacts;
  const seen = { before: 0 };
  return runRepositoryMethod(
    tenantId,
    method,
    args,
    (data) => {
      seen.before = data.contacts.length;
      before?.(data);
    },
    (data) => {
      const after = data.contacts.length;
      if (after <= seen.before || after <= cap) return;
      if (ent.state === "expired") throw new MailerError("Your Event Mailer plan has ended, so new contacts can't be added. Renew from Plan & Billing (/account/profile).");
      throw new MailerError(
        `Your plan allows ${cap.toLocaleString("en-IN")} contacts — this would make ${after.toLocaleString("en-IN")}. Upgrade from Plan & Billing (/account/profile).`,
      );
    },
  );
}

/**
 * Brand Settings in live mode: same rules as mock mode, plus the logo must
 * be this company's own Storage upload (never an inline image — Firestore's
 * document limit, and mail apps block them). The replaced file is deleted.
 */
async function saveBrandSettingsLive(tenantId: string, input: unknown): Promise<unknown> {
  const clean = cleanBrandInput(input);
  if (!clean.ok) throw new MailerError(clean.error);
  if (clean.value.logoUrl && !ownLogoPath(tenantId, clean.value.logoUrl)) {
    throw new MailerError("That logo couldn't be saved — upload it again.");
  }
  const seen: { previous: string | null } = { previous: null };
  const saved = await runRepositoryMethod(tenantId, "saveBrandSettings", [clean.value], (data) => {
    seen.previous = data.brand?.logoUrl ?? null;
  });
  const oldPath = seen.previous !== clean.value.logoUrl ? ownLogoPath(tenantId, seen.previous) : null;
  if (oldPath) await removeMailerLogo(oldPath);
  return saved;
}

/**
 * Erases one person everywhere. The logs and social posts go first: they're
 * found through the contact's id, so if that step fails the contact is still
 * there and the admin can simply try again.
 */
async function erasePersonLive(tenantId: string, method: "deleteContact" | "erasePerson", who: unknown, options: unknown): Promise<EraseResult> {
  if (typeof who !== "string" || !who.trim()) throw new MailerError("That request isn't valid.");
  const doNotEmail = Boolean((options as { doNotEmail?: unknown } | null)?.doNotEmail);
  const data = await guard(() => announcementDeps.readData(tenantId));
  const email = method === "deleteContact" ? data?.contacts.find((c) => c.id === who)?.email : who;
  if (!data || !email) return { found: false, livePosts: [] };
  const person = findPerson(data, email);
  const logs = await guard(() => erasePersonFromLogs(tenantId, person));
  const found = await guard(() =>
    withMailerData(tenantId, (current) => {
      if (doNotEmail && isValidEmail(person.email)) addOptOut(current, person.email, new Date().toISOString());
      return erasePersonFrom(current, person);
    }),
  );
  return { found: found || logs.found, livePosts: logs.livePosts };
}

async function exportPersonLive(tenantId: string, email: unknown): Promise<PersonExport> {
  if (typeof email !== "string" || !email.trim()) throw new MailerError("That request isn't valid.");
  const data = (await guard(() => announcementDeps.readData(tenantId))) ?? startingData();
  const person = findPerson(data, email);
  const [main, logs] = [exportPersonFrom(data, person, new Date().toISOString()), await guard(() => exportPersonFromLogs(tenantId, person))];
  return { ...main, automaticEmails: [...main.automaticEmails, ...logs.automaticEmails], socialPosts: logs.socialPosts };
}

/** The Plan page: the company's plan and what it has used. */
async function planUsageLive(tenantId: string): Promise<MailerPlanUsage> {
  return guard(async () => {
    const month = usageMonth(Date.now());
    const [record, emails, ai, data, health, checkout, payments] = await Promise.all([
      planRecord(tenantId),
      emailsUsed(tenantId, month),
      aiUsed(tenantId, month),
      announcementDeps.readData(tenantId),
      sendingHealth(tenantId),
      planCheckoutReady(),
      planPayments(tenantId),
    ]);
    const plan = currentPlan(record, Date.now());
    const paidUntil = plan.id === "free" ? null : (record?.paidUntil ?? null);
    // A plan the owner set by hand is changed by the owner.
    const byHand = plan.id !== "free" && !paidUntil;
    return { plan: plan.id, contacts: data?.contacts.length ?? 0, emails, ai, month, limitsOn: planLimitsOn(), paidUntil, checkout: checkout && !byHand, payments, shared: { ...totalsOf(health.days), paused: health.paused ? pauseMessage(health.paused) : null } };
  });
}

async function runRepositoryMethod(
  tenantId: string,
  method: string,
  args: unknown[],
  /** Sees the data before the method runs (inside the transaction — no side effects). */
  before?: (data: MailerData) => void,
  /** Sees the data after the method ran; throwing abandons the write. */
  after?: (data: MailerData) => void,
): Promise<unknown> {
  const plan = planLimitsOn() && (method === "saveContact" || method === "importContacts") ? await guard(() => planOf(tenantId)) : null;
  return guard(() =>
    withMailerData(tenantId, async (data) => {
      before?.(data);
      const contactsBefore = data.contacts.length;
      const store = memoryStore();
      store.setItem(MAILER_STORAGE_KEY, JSON.stringify(data));
      const repo = new LocalStorageMailerRepository(store);
      const fn = (repo as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method]!;
      let result: unknown;
      try {
        result = await fn.apply(repo, args);
      } catch (err) {
        // Bad input shapes from the browser surface as TypeErrors inside the rules.
        if (err instanceof MailerError) throw err;
        throw new MailerError("That request isn't valid.");
      }
      Object.assign(data, JSON.parse(store.getItem(MAILER_STORAGE_KEY)!) as MailerData);
      // Only adding is refused: a company over its limit (after a downgrade) keeps and can edit what it has.
      if (plan && data.contacts.length > contactsBefore && data.contacts.length > plan.maxContacts) {
        throw new MailerError(contactLimitMessage(plan, contactsBefore, data.contacts.length));
      }
      return result;
    }),
  );
}

// --- senders --------------------------------------------------------------

export async function listSenders(tenantId: string): Promise<MailerSender[]> {
  const configs = await guard(() => listEmailConfigs(tenantId));
  return configs
    .filter((c) => canSendWith(c).ok)
    .map((c) => ({ id: c.id, label: c.label, senderName: c.senderName, fromEmail: c.fromEmail, isDefault: c.isDefault, canBroadcast: c.provider === "resend" }));
}

/** The verified Email Configuration to send from: the one picked, else the default verified one. */
export async function resolveSender(tenantId: string, senderId: string | null | undefined): Promise<EmailConfigView> {
  const configs = await guard(() => listEmailConfigs(tenantId));
  const usable = configs.filter((c) => canSendWith(c).ok);
  const config = senderId ? configs.find((c) => c.id === senderId) : (usable.find((c) => c.isDefault) ?? usable[0]);
  if (!config) {
    throw new MailerError(
      senderId
        ? "That email configuration doesn't exist."
        : "There's no verified email configuration yet. Open Email Settings, test the connection and send a test email first.",
    );
  }
  const allowed = canSendWith(config);
  if (!allowed.ok) throw new MailerError(allowed.reason);
  if (!createUnsubscribeToken(tenantId, "check")) {
    throw new MailerError("Unsubscribe links need MAILER_CREDENTIAL_ENCRYPTION_KEY on the server.");
  }
  return config;
}

// --- live send ------------------------------------------------------------

type Outcome = Pick<CampaignRecipient, "status" | "providerMessageId" | "error" | "events">;

async function sendOne(transport: EmailTransport, email: OutgoingEmail): Promise<Outcome> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const { messageId } = await transport.send(email);
      return { status: "sent", providerMessageId: messageId, error: null, events: [{ type: "sent", at: new Date().toISOString() }] };
    } catch (err) {
      const safe = err instanceof EmailDeliveryError ? err.safe : null;
      if (safe?.retryable && attempt < 2) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      const message = err instanceof EmailDeliveryError ? err.message : "Something went wrong sending to this address.";
      return { status: "failed", providerMessageId: null, error: message, events: [{ type: "failed", at: new Date().toISOString() }] };
    }
  }
}

async function saveProgress(tenantId: string, campaignId: string, outcomes: Map<string, Outcome>, done: boolean) {
  return guard(() =>
    withMailerData(tenantId, (data) => {
      const campaign = data.campaigns.find((c) => c.id === campaignId);
      if (!campaign) return null; // deleted while sending
      for (const r of campaign.recipients) {
        const outcome = outcomes.get(r.contactId);
        if (!outcome) continue;
        // A bounce can be reported while the campaign is still sending: keep it.
        if (r.status === "bounced") r.providerMessageId = outcome.providerMessageId;
        else Object.assign(r, outcome);
      }
      if (done && campaign.delivery) {
        campaign.delivery.state = "done";
        campaign.delivery.finishedAt = new Date().toISOString();
      }
      campaign.updatedAt = new Date().toISOString();
      return structuredClone(campaign);
      // Never re-created: the company may have deleted its account while this was sending.
    }, { create: false }),
  );
}

/**
 * Sends a draft campaign for real. The campaign is claimed first (marked
 * sent, every recipient "queued") in one transaction, so a double click or
 * a second tab can't send it twice; then each person gets their own
 * personalised message with their own unsubscribe link.
 *
 * `origin` is where this app is reachable, for the unsubscribe links.
 */
export async function sendCampaignLive(tenantId: string, campaignId: unknown, senderId: unknown, origin: string) {
  if (typeof campaignId !== "string" || !campaignId) throw new MailerError("That campaign no longer exists.");
  if (senderId !== null && senderId !== undefined && typeof senderId !== "string") throw new MailerError("Pick who the campaign is sent from.");

  // Plan check first: the plan must be running and this send must fit in the month's email limit.
  const snapshot = await guard(() => announcementDeps.readData(tenantId));
  const planned = snapshot?.campaigns.find((c) => c.id === campaignId);
  const plannedCount = planned && snapshot ? resolveAudience(planned.audience, snapshot.contacts, snapshot.lists).recipients.length : 0;
  await guard(() => requireMailerSend(tenantId, plannedCount));

  const config = await resolveSender(tenantId, senderId);

  const claim = await guard(() =>
    withMailerData(tenantId, async (data, tx) => {
      const campaign = data.campaigns.find((c) => c.id === campaignId);
      if (!campaign) throw new MailerError("That campaign no longer exists.");
      if (campaign.status !== "draft") throw new MailerError("This campaign has already been sent.");
      if (!campaign.subject.trim()) throw new MailerError("Add a subject line before sending.");
      if (!campaign.body.trim()) throw new MailerError("Add a message before sending.");
      if (campaign.kind === "invitation" && !campaign.eventId) throw new MailerError("Pick the event this invitation is for.");

      const { recipients } = resolveAudience(campaign.audience, data.contacts, data.lists);
      if (recipients.length === 0) throw new MailerError("No subscribed contacts selected — pick at least one contact or list.");
      if (recipients.length > MAX_LIVE_RECIPIENTS) {
        throw new MailerError(`One campaign can go to at most ${MAX_LIVE_RECIPIENTS} people for now — split the audience into smaller lists.`);
      }

      // Same transaction as the claim: the campaign is only marked sent if the plan covers everyone.
      const reservation = await reserveEmailsIn(tx, tenantId, recipients.length, { provider: config.provider });

      const now = new Date().toISOString();
      campaign.status = "sent";
      campaign.simulated = false;
      campaign.sentAt = now;
      campaign.updatedAt = now;
      campaign.delivery = {
        state: "sending",
        senderId: config.id,
        senderLabel: config.label,
        fromName: campaign.senderName.trim() || config.senderName,
        fromEmail: config.fromEmail,
        startedAt: now,
        finishedAt: null,
      };
      campaign.recipients = recipients.map((c) => ({
        contactId: c.id,
        email: c.email,
        name: contactDisplayName(c),
        status: "queued",
        providerMessageId: null,
        error: null,
        events: [],
      }));
      const event: MailerEvent | null = data.events.find((e) => e.id === campaign.eventId) ?? null;
      const brand = liveBrand(data);
      return { campaign: structuredClone(campaign), contacts: structuredClone(recipients) as MailerContact[], event, brand, reservation };
    }),
  );

  const { campaign, contacts, event, brand, reservation } = claim;
  const delivery = campaign.delivery!;
  const outcomes = new Map<string, Outcome>();
  let loaded: ConfigTransport | null = null;

  try {
    try {
      loaded = await loadTransportForConfig(tenantId, config.id);
    } catch (err) {
      const message = err instanceof EmailDeliveryError || err instanceof EmailConfigError ? err.message : "Couldn't connect to your email server.";
      const at = new Date().toISOString();
      for (const c of contacts) outcomes.set(c.id, { status: "failed", providerMessageId: null, error: message, events: [{ type: "failed", at }] });
      return await saveProgress(tenantId, campaign.id, outcomes, true);
    }

    for (const [i, contact] of contacts.entries()) {
      const token = createUnsubscribeToken(tenantId, contact.id)!;
      const unsubscribeUrl = `${origin}/mailer/unsubscribe?t=${encodeURIComponent(token)}`;
      const rendered = renderEmail(campaign.kind, campaign, tokenValuesFor(contact, event, delivery.fromName), { unsubscribeUrl, brand, headerLogo: campaign.showLogo !== false });
      outcomes.set(
        contact.id,
        await sendOne(loaded.transport, {
          from: { name: delivery.fromName, address: delivery.fromEmail },
          replyTo: config.replyToEmail ? { name: config.replyToName, address: config.replyToEmail } : null,
          to: contact.email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
        }),
      );
      if ((i + 1) % PROGRESS_EVERY === 0 && i + 1 < contacts.length) await saveProgress(tenantId, campaign.id, outcomes, false).catch(() => null);
      if (i + 1 < contacts.length) await sleep(SEND_GAP_MS);
    }
    await loaded.rotateIfNeeded().catch(() => {});
  } finally {
    loaded?.transport.close();
    await releaseEmails(reservation, [...outcomes.values()].filter((o) => o.status === "failed").length);
  }

  await recordMailerEmails(tenantId, [...outcomes.values()].filter((o) => o.status !== "failed").length);
  return saveProgress(tenantId, campaign.id, outcomes, true);
}

/** The brand for a real send — an inline (mock-only) logo is dropped, since mail apps block those. */
export function liveBrand(data: MailerData) {
  const brand = brandOf(data);
  if (!brand) return null;
  return brand.logoUrl?.startsWith("data:") ? { ...brand, logoUrl: null } : brand;
}

// --- birthday / work-anniversary automations --------------------------------

/**
 * Sends the automatic emails due on `date` (default: today, India time)
 * for one company. Jobs are claimed first (logged as "sending" in one
 * transaction), so overlapping runs — the daily job and a "Run now" click —
 * can't send the same email twice. Failed ones are retried on the next run.
 */
/**
 * Runs the automations due on `date` (default: today, India time): the
 * personal emails and, unless `parts` says otherwise, the team
 * announcements. "Run now" runs both; the daily job runs each part only once
 * its time of day has come.
 */
export async function runAutomationsLive(
  tenantId: string,
  options: { date?: unknown; origin: string; parts?: { personal: boolean; announcements: boolean } },
): Promise<AutomationRunResult> {
  const date = typeof options.date === "string" && isValidCalendarDate(options.date) ? options.date : todayIn(Date.now());
  const parts = options.parts ?? { personal: true, announcements: true };
  // An ended plan (or a full month) sends nothing — the daily job logs it and moves on.
  await guard(() => requireMailerSend(tenantId, 1));
  const personal = parts.personal ? (await runPersonalAutomationsLive(tenantId, date, options)).entries : [];
  const announcements = parts.announcements ? await guard(() => runAnnouncementsLive(announcementDeps, tenantId, date, options.origin)) : [];
  const entries = [...personal, ...announcements];
  await recordMailerEmails(tenantId, entries.reduce((n, e) => n + (e.sentCount ?? (e.status === "sent" ? 1 : 0)), 0));
  return { date, entries };
}

/** The company's Mailer data as saved, or null when there's none yet. */
export function readMailerData(tenantId: string): Promise<MailerData | null> {
  return guard(() => announcementDeps.readData(tenantId));
}

/** What the team-announcement module borrows from here. */
const announcementDeps: AnnouncementDeps = {
  async readData(tenantId) {
    const snap = await dataRef(tenantId).get();
    return snap.exists ? parseData(snap.get("json")) : null;
  },
  async updateData(tenantId, mutate) {
    await withMailerData(tenantId, (data) => void mutate(data), { create: false });
  },
  resolveSender: (tenantId, senderId) => resolveSender(tenantId, senderId),
  async openTransport(tenantId, configId) {
    try {
      return await loadTransportForConfig(tenantId, configId);
    } catch (err) {
      if (err instanceof EmailConfigError) throw new MailerError(err.message);
      throw err;
    }
  },
  brandFor: (data) => liveBrand(data),
};

/** Testing aid ("Reset this day"): forgets what was sent for `date`, so Run now can send it again. */
export async function resetAutomationDayLive(tenantId: string, dateInput: unknown): Promise<void> {
  if (typeof dateInput !== "string" || !isValidCalendarDate(dateInput)) throw new MailerError("Pick a valid day.");
  const date = dateInput;
  await guard(() => forgetAnnouncementsOn(tenantId, date));
  await guard(() => withMailerData(tenantId, (data) => void (data.automationLog = forgetDay(data.automationLog, date)), { create: false }));
}

/** "Run now" preview: what would be sent on `date`, before anything is. */
export async function previewAutomationsLive(tenantId: string, dateInput: unknown): Promise<AutomationPreview> {
  const date = typeof dateInput === "string" && isValidCalendarDate(dateInput) ? dateInput : todayIn(Date.now());
  const data = (await guard(() => announcementDeps.readData(tenantId))) ?? startingData();
  return guard(() => previewAnnouncementsLive(data, tenantId, date));
}

/**
 * "Send test to me": one automation's email with sample data, to the
 * signed-in admin only, using the settings as edited on the page (checked
 * the same way as saving, but not saved).
 */
export async function sendAutomationTestLive(tenantId: string, toEmail: string | null, kindInput: unknown, settingsInput: unknown): Promise<{ sentTo: string | null }> {
  const to = (toEmail ?? "").trim().toLowerCase();
  if (!to || !isValidEmail(to)) throw new MailerError("Your account has no email address to send the test to.");
  const kind = AUTOMATION_KINDS.find((k) => k.kind === kindInput)?.kind as AutomationKind | undefined;
  if (!kind) throw new MailerError("That request isn't valid.");

  const data = (await guard(() => announcementDeps.readData(tenantId))) ?? startingData();
  // Clean the edited settings with the same rules as saving, on a copy (nothing is stored).
  const store = memoryStore();
  store.setItem(MAILER_STORAGE_KEY, JSON.stringify(data));
  let settings: AutomationSettings;
  try {
    settings = await new LocalStorageMailerRepository(store).saveAutomationSettings(settingsInput as AutomationSettings);
  } catch (err) {
    if (err instanceof MailerError) throw err;
    throw new MailerError("That request isn't valid.");
  }

  await guard(() => requireMailerSend(tenantId, 1));
  const config = await resolveSender(tenantId, settings.senderId);
  const fromName = settings.senderName.trim() || config.senderName;
  const reader: MailerContact = { ...sampleReader, firstName: "Priya" };
  const content = isAnnouncementKind(kind)
    ? announcementEmailFor(settings, sampleAnnouncementGroup(kind), reader, fromName)
    : applyAutomationTokens(settings.rules[kind].content, sampleAutomationTokens());
  const rendered = renderEmail(kind, content, tokenValuesFor(reader, null, fromName), { brand: liveBrand(data) });

  // Tests through the shared account count towards the plan, like the one in Email Settings.
  const reservation = config.provider === "shared" ? await guard(() => reserveEmails(tenantId, 1, { provider: config.provider })) : null;
  let sent = false;
  let loaded: ConfigTransport | null = null;
  try {
    try {
      loaded = await loadTransportForConfig(tenantId, config.id);
    } catch (err) {
      throw new MailerError(err instanceof EmailDeliveryError || err instanceof EmailConfigError ? err.message : "Couldn't connect to your email server.");
    }
    const outcome = await sendOne(loaded.transport, {
      from: { name: fromName, address: config.fromEmail },
      replyTo: config.replyToEmail ? { name: config.replyToName, address: config.replyToEmail } : null,
      to,
      subject: `[Test] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
    });
    if (outcome.status !== "sent") throw new MailerError(outcome.error ?? "The test email couldn't be sent.");
    sent = true;
  } finally {
    if (reservation && !sent) await releaseEmails(reservation, 1);
    loaded?.transport.close();
  }
  await recordMailerEmails(tenantId, 1);
  return { sentTo: to };
}

/** The pretend reader in test emails. */
const sampleReader: MailerContact = {
  id: "sample-reader",
  firstName: "Priya",
  lastName: "Sharma",
  email: "priya@example.com",
  company: "",
  phone: "",
  eventIds: [],
  roles: ["employee"],
  dateOfBirth: "",
  joiningDate: "",
  department: "",
  subscribed: true,
  createdAt: "",
  updatedAt: "",
};

/** Minutes since midnight in India time. */
function minutesIn(nowMs: number): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: AUTOMATION_TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date(nowMs))
    .split(":")
    .map(Number) as [number, number];
  return h * 60 + m;
}

async function runPersonalAutomationsLive(tenantId: string, date: string, options: { origin: string }): Promise<AutomationRunResult> {

  const claim = await guard(() =>
    withMailerData(
      tenantId,
      (data) => {
        const settings = automationSettingsOf(data);
        const jobs = planAutomations(data, date);
        if (jobs.length) {
          const at = new Date().toISOString();
          data.automationLog = mergeLog(data.automationLog, jobs.map((j) => logEntryFor(j, "sending", null, at)));
        }
        return { settings, jobs: structuredClone(jobs) as AutomationJob[], brand: liveBrand(data) };
      },
      { create: false },
    ),
  );
  const { settings, jobs, brand } = claim;
  if (jobs.length === 0) return { date, entries: [] };

  const results: AutomationLogEntry[] = [];
  const finish = async () => {
    await guard(() => withMailerData(tenantId, (data) => void (data.automationLog = mergeLog(data.automationLog, results)), { create: false }));
    return { date, entries: results };
  };
  const failAll = (message: string) => {
    const at = new Date().toISOString();
    for (const job of jobs) results.push(logEntryFor(job, "failed", message, at));
  };

  let config: EmailConfigView;
  try {
    config = await resolveSender(tenantId, settings.senderId);
  } catch (err) {
    failAll(err instanceof MailerError ? err.message : "Couldn't pick the email configuration to send from.");
    return finish();
  }

  let reservation: Reservation;
  try {
    reservation = await guard(() => reserveEmails(tenantId, jobs.length, { provider: config.provider, partial: true }));
  } catch (err) {
    failAll(err instanceof MailerError ? err.message : "Couldn't check your plan's email allowance.");
    return finish();
  }
  // Past the plan's allowance: logged as failed, and tried again if the daily job runs again today.
  for (const job of jobs.splice(reservation.granted)) results.push(logEntryFor(job, "failed", reservation.message, new Date().toISOString()));

  let sent = 0;
  let loaded: ConfigTransport | null = null;
  try {
    try {
      loaded = await loadTransportForConfig(tenantId, config.id);
    } catch (err) {
      failAll(err instanceof EmailDeliveryError || err instanceof EmailConfigError ? err.message : "Couldn't connect to your email server.");
      return await finish();
    }
    const fromName = settings.senderName.trim() || config.senderName;
    for (const [i, job] of jobs.entries()) {
      const token = createUnsubscribeToken(tenantId, job.recipient.id)!;
      const unsubscribeUrl = `${options.origin}/mailer/unsubscribe?t=${encodeURIComponent(token)}`;
      const content = applyAutomationTokens(settings.rules[job.kind].content, job.tokens);
      const rendered = renderEmail(job.kind, content, tokenValuesFor(job.recipient, null, fromName), { unsubscribeUrl, brand });
      const outcome = await sendOne(loaded.transport, {
        from: { name: fromName, address: config.fromEmail },
        replyTo: config.replyToEmail ? { name: config.replyToName, address: config.replyToEmail } : null,
        to: job.recipient.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
      });
      if (outcome.status === "sent") sent += 1;
      results.push(logEntryFor(job, outcome.status === "sent" ? "sent" : "failed", outcome.error, new Date().toISOString()));
      if (i + 1 < jobs.length) await sleep(SEND_GAP_MS);
    }
  } finally {
    loaded?.transport.close();
    await releaseEmails(reservation, reservation.granted - sent);
  }
  return finish();
}

/** Once a day: deletes what's older than the company's time limit. A failure is tried again on the next run and never stops the emails. */
async function deleteOldData(tenantId: string, data: MailerData, nowMs: number): Promise<void> {
  const cutoff = retentionCutoff(data.retentionMonths, nowMs);
  const today = todayIn(nowMs);
  if (!cutoff || data.retentionRanOn === today) return;
  try {
    const done = await expireLogs(tenantId, cutoff);
    await withMailerData(
      tenantId,
      (current) => {
        // The admin may have changed or switched off the limit meanwhile.
        const now = retentionCutoff(current.retentionMonths, nowMs);
        if (!now) return;
        expireOldData(current, now);
        if (done && now === cutoff) current.retentionRanOn = today;
      },
      { create: false },
    );
  } catch (err) {
    console.error("[mailer] deleting old data failed", { name: (err as Error)?.name });
  }
}

/**
 * The daily job (app/api/cron/mailer-automations): every company with an
 * automation switched on, once it's past AUTOMATION_SEND_HOUR in India.
 * Safe to call as often as you like — already-sent emails are skipped.
 * Also deletes old data, once a day, for companies that chose a time limit.
 */
export async function runAutomationsForAllTenants(origin: string, nowMs = Date.now()) {
  const personalDue = hourIn(nowMs) >= AUTOMATION_SEND_HOUR;
  const nowMinutes = minutesIn(nowMs);
  // Nothing goes out before 06:00 India time (the earliest "Send at").
  if (nowMinutes < 6 * 60) return { ran: false as const, reason: "waiting until 06:00 India time", tenants: 0, sent: 0, failed: 0 };
  const refs = await mailerFirestore().collection("mailerTenants").listDocuments();
  let tenants = 0;
  let sent = 0;
  let failed = 0;
  for (const ref of refs) {
    try {
      const snap = await dataRef(ref.id).get();
      if (!snap.exists) continue;
      const data = parseData(snap.get("json"));
      await deleteOldData(ref.id, data, nowMs);
      const settings = automationSettingsOf(data);
      const [sh, sm] = (settings.announcementSchedule ?? defaultAnnouncementSchedule()).sendAt.split(":").map(Number) as [number, number];
      const parts = {
        personal: personalDue && (Object.entries(settings.rules) as [AutomationKind, { enabled: boolean }][]).some(([k, r]) => r.enabled && !isAnnouncementKind(k)),
        announcements: nowMinutes >= sh * 60 + sm && ANNOUNCEMENT_KINDS.some((k) => settings.rules[k].enabled),
      };
      if (!parts.personal && !parts.announcements) continue;
      tenants += 1;
      const result = await runAutomationsLive(ref.id, { origin, parts });
      // Announcement summaries count everyone they went to.
      sent += result.entries.reduce((n, e) => n + (e.sentCount ?? (e.status === "sent" ? 1 : 0)), 0);
      failed += result.entries.reduce((n, e) => n + (e.failedCount ?? (e.status === "failed" ? 1 : 0)), 0);
    } catch (err) {
      // One company's problem mustn't stop the others.
      console.error("[mailer] automations failed for a tenant", { name: (err as Error)?.name });
    }
  }
  return { ran: true as const, reason: null, tenants, sent, failed };
}

// --- unsubscribe ----------------------------------------------------------

function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 2)}${"*".repeat(Math.max(1, Math.min(6, local.length - 2)))}@${domain}`;
}

/** For the unsubscribe page: who the link is for (masked), without changing anything. */
export async function describeUnsubscribe(token: unknown): Promise<{ maskedEmail: string; subscribed: boolean } | null> {
  const parsed = verifyUnsubscribeToken(token);
  if (!parsed) return null;
  try {
    const snap = await dataRef(parsed.tenantId).get();
    if (!snap.exists) return null;
    const contact = parseData(snap.get("json")).contacts.find((c) => c.id === parsed.contactId);
    return contact ? { maskedEmail: maskEmail(contact.email), subscribed: contact.subscribed } : null;
  } catch {
    return null;
  }
}

/**
 * A shared email to `email` bounced for good or was marked as spam
 * (services/mailer/delivery-events.ts): it goes on the do-not-email list, and
 * the campaign it belonged to shows the bounce.
 */
export async function markUndeliverableLive(tenantId: string, problem: { email: string; emailId: string; reason: "bounced" | "complaint" }): Promise<void> {
  await withMailerData(
    tenantId,
    (data) => {
      const at = new Date().toISOString();
      addOptOut(data, problem.email, at, problem.reason);
      syncOptOuts(data);
      if (problem.reason !== "bounced") return;
      for (const c of data.campaigns) {
        for (const r of c.recipients) {
          // Until progress is saved, a running campaign doesn't know its email ids yet.
          const same = r.providerMessageId === problem.emailId || (!r.providerMessageId && r.status === "queued" && r.email === problem.email && c.delivery?.state === "sending");
          if (!same || r.status === "bounced") continue;
          Object.assign(r, { status: "bounced", error: "Bounced: this address doesn't accept email.", events: [...r.events, { type: "bounced", at }] });
        }
      }
    },
    { create: false },
  );
}

/** Marks the contact unsubscribed. Returns false when the link is invalid or the contact is gone. */
export async function unsubscribeByToken(token: unknown): Promise<boolean> {
  const parsed = verifyUnsubscribeToken(token);
  if (!parsed) return false;
  try {
    return await withMailerData(
      parsed.tenantId,
      (data) => {
        const contact = data.contacts.find((c) => c.id === parsed.contactId);
        if (!contact) return false;
        if (contact.subscribed) {
          contact.subscribed = false;
          contact.updatedAt = new Date().toISOString();
        }
        // Remembered by address, so deleting and importing them again can't undo it.
        addOptOut(data, contact.email, new Date().toISOString());
        return true;
      },
      { create: false },
    );
  } catch (err) {
    console.error("[mailer] unsubscribe failed", { name: (err as Error)?.name });
    return false;
  }
}
