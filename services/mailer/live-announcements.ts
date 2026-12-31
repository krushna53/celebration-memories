import "server-only";
import { createHash, randomUUID } from "node:crypto";

import type { AnnouncementKind, AnnouncementGroup } from "@/lib/mailer/announcements";
import type { AutomationLogEntry, AutomationPreview, AutomationSettings, MailerBrand, MailerContact, MailerData } from "@/types/mailer";
import {
  ANNOUNCEMENT_KINDS,
  announcementEmailFor,
  announcementKey,
  announcementSummary,
  buildAutomationPreview,
  planAnnouncements,
  summarizeByKind,
} from "@/lib/mailer/announcements";
import { automationSettingsOf, mergeLog } from "@/lib/mailer/automations";
import { contactDisplayName } from "@/lib/mailer/email";
import { renderEmail } from "@/lib/mailer/email-html";
import { tokenValuesFor } from "@/lib/mailer/tokens";
import { MailerError } from "@/features/mailer/repository/types";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import { companyHolidayDays } from "@/services/company-holidays";
import type { EmailConfigView } from "@/types/mailer-email-config";
import { EmailDeliveryError, type EmailTransport, type OutgoingEmail } from "@/services/mailer-email-config/transport";
import { releaseEmails, reserveEmails } from "@/services/mailer/plan-usage";
import { createUnsubscribeToken } from "@/services/mailer/unsubscribe-token";
import { companyTokenInputOf } from "@/lib/mailer/company";

/**
 * Team announcements in live mode (lib/mailer/announcements.ts has the
 * rules). Every (recipient, celebrated person) pair is recorded in its own
 * Firestore document, mailerTenants/{tenantId}/announcementLog/{hash of the send key}:
 *   { key, automationType, celebrantIds, celebrantNames, date, recipientEmail,
 *     status: sending | sent | failed, error, messageId, at }
 * Recipients are claimed in a transaction before sending (status
 * "sending"), so the daily job running twice, or "Run now" clicked again,
 * never tells the same person about the same celebration twice; someone
 * added later that day goes out as one more email with just the new name.
 * Failed ones are retried on the next run.
 *
 * Each person gets their own email (one "to" — never CC/BCC). With Resend
 * they go through the batch API, 100 per request, a short pause between
 * requests (Resend allows about 2 per second) and retries with backoff when
 * Resend is busy; an idempotency key makes a retried request not send twice.
 */

/** Pause between batch requests — Resend's default limit is 2 requests per second. */
const BATCH_GAP_MS = 600;
/** Pause between single emails when the provider has no batch API (SMTP). */
const SINGLE_GAP_MS = 300;
const MAX_ATTEMPTS = 3;
/** Emails per claim/send round for providers without a batch API. */
const SINGLE_CHUNK = 25;

type EmailBrand = Pick<MailerBrand, "logoUrl" | "primaryColor" | "secondaryColor"> | null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the live mailer lends this module (kept in live-mailer.ts with the rest of the Firestore access). */
export interface AnnouncementDeps {
  readData(tenantId: string): Promise<MailerData | null>;
  updateData(tenantId: string, mutate: (data: MailerData) => void): Promise<void>;
  resolveSender(tenantId: string, senderId: string | null): Promise<EmailConfigView>;
  openTransport(tenantId: string, configId: string): Promise<{ transport: EmailTransport }>;
  brandFor(data: MailerData): EmailBrand;
}

function logCol(tenantId: string) {
  return mailerTenantDoc(tenantId).collection("announcementLog");
}

function keyDocId(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 40);
}

/** Company days off around `date` from the Holiday Calendar; Sundays-only when it can't be read. */
export async function holidaysAround(tenantId: string, date: string): Promise<Set<string>> {
  const year = Number(date.slice(0, 4));
  try {
    return new Set(await companyHolidayDays(tenantId, [year - 1, year]));
  } catch (err) {
    console.error("[mailer] holiday calendar unavailable for announcements", { name: (err as Error)?.name });
    return new Set();
  }
}

/**
 * (Recipient, celebrant) send keys already handled (sending or sent) for
 * `date`. Works for older log documents too, which covered several
 * celebrants in one document (celebrantIds).
 */
async function handledKeys(tenantId: string, date: string): Promise<Set<string>> {
  const snap = await logCol(tenantId).where("date", "==", date).get();
  const keys = new Set<string>();
  for (const d of snap.docs) {
    if (d.get("status") === "failed") continue;
    const kind = d.get("automationType") as AnnouncementKind;
    const email = String(d.get("recipientEmail") ?? "");
    for (const id of (d.get("celebrantIds") as string[] | undefined) ?? []) keys.add(announcementKey(kind, date, email, id));
  }
  return keys;
}

const markerRef = (tenantId: string, group: AnnouncementGroup, email: string, celebrantId: string) =>
  logCol(tenantId).doc(keyDocId(announcementKey(group.kind, group.sendDay, email, celebrantId)));

/**
 * Claims recipients in one transaction, one marker document per (recipient,
 * celebrant). A recipient is claimed only when none of their markers is
 * taken by another run (or the last try failed); the rest wait for the next run.
 */
async function claim(tenantId: string, group: AnnouncementGroup, recipients: MailerContact[]): Promise<MailerContact[]> {
  const refs = recipients.map((r) => group.celebrants.map((c) => markerRef(tenantId, group, r.email, c.contact.id)));
  return mailerFirestore().runTransaction(async (tx) => {
    const snaps = await tx.getAll(...refs.flat());
    const claimed: MailerContact[] = [];
    const at = new Date().toISOString();
    let i = 0;
    recipients.forEach((r, ri) => {
      const mine = snaps.slice(i, i + refs[ri]!.length);
      i += refs[ri]!.length;
      if (mine.some((snap) => snap.exists && snap.get("status") !== "failed")) return;
      claimed.push(r);
      group.celebrants.forEach((c, ci) => {
        tx.set(refs[ri]![ci]!, {
          key: announcementKey(group.kind, group.sendDay, r.email, c.contact.id),
          automationType: group.kind,
          celebrantIds: [c.contact.id],
          celebrantNames: [contactDisplayName(c.contact)],
          date: group.sendDay,
          recipientEmail: r.email.toLowerCase(),
          status: "sending",
          error: null,
          messageId: null,
          at,
        });
      });
    });
    return claimed;
  });
}

async function record(tenantId: string, group: AnnouncementGroup, results: { recipient: MailerContact; messageId: string | null; error: string | null }[]) {
  const batch = mailerFirestore().batch();
  const at = new Date().toISOString();
  for (const r of results) {
    for (const c of group.celebrants) {
      batch.update(markerRef(tenantId, group, r.recipient.email, c.contact.id), {
        status: r.error ? "failed" : "sent",
        error: r.error,
        messageId: r.messageId,
        at,
      });
    }
  }
  await batch.commit();
}

const deliveryMessage = (err: unknown) => (err instanceof EmailDeliveryError ? err.message : "Something went wrong sending this email.");

/**
 * Sends one chunk: a batch request when the provider has one (retried with
 * backoff when it's busy), otherwise one by one.
 */
async function deliver(transport: EmailTransport, emails: OutgoingEmail[], idempotencyKey: string): Promise<{ messageId: string | null; error: string | null }[]> {
  if (transport.sendBatch) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const { messageIds, errors } = await transport.sendBatch(emails, { idempotencyKey });
        return messageIds.map((messageId, i) => ({ messageId, error: errors?.[i] ?? null }));
      } catch (err) {
        const retryable = err instanceof EmailDeliveryError && err.safe.retryable;
        if (retryable && attempt < MAX_ATTEMPTS) {
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        const error = deliveryMessage(err);
        return emails.map(() => ({ messageId: null, error }));
      }
    }
  }
  const out: { messageId: string | null; error: string | null }[] = [];
  for (const [i, email] of emails.entries()) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        out.push({ messageId: (await transport.send(email)).messageId, error: null });
        break;
      } catch (err) {
        if (err instanceof EmailDeliveryError && err.safe.retryable && attempt < MAX_ATTEMPTS) {
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        out.push({ messageId: null, error: deliveryMessage(err) });
        break;
      }
    }
    if (i + 1 < emails.length) await sleep(SINGLE_GAP_MS);
  }
  return out;
}

/**
 * Sends the team announcements due on `date` for one company and returns
 * one summary log entry per announcement type (also saved to the log).
 */
export async function runAnnouncementsLive(deps: AnnouncementDeps, tenantId: string, date: string, origin: string): Promise<AutomationLogEntry[]> {
  const data = await deps.readData(tenantId);
  if (!data) return [];
  const settings = automationSettingsOf(data);
  if (!ANNOUNCEMENT_KINDS.some((k) => settings.rules[k].enabled)) return [];

  const holidays = await holidaysAround(tenantId, date);
  const handled = await handledKeys(tenantId, date);
  const groups = planAnnouncements(data, settings, date, holidays, (k) => handled.has(k)).filter((g) => g.recipients.length > 0);
  if (groups.length === 0) return [];

  const counts = new Map<AnnouncementKind, { sent: number; failed: number; error: string | null }>();
  const add = (kind: AnnouncementKind, sent: number, failed: number, error: string | null = null) => {
    const c = counts.get(kind) ?? { sent: 0, failed: 0, error: null };
    counts.set(kind, { sent: c.sent + sent, failed: c.failed + failed, error: error ?? c.error });
  };

  let config: EmailConfigView | null = null;
  let transport: EmailTransport | null = null;
  try {
    config = await deps.resolveSender(tenantId, settings.senderId);
    transport = (await deps.openTransport(tenantId, config.id)).transport;
  } catch (err) {
    // Nothing was claimed, so the next run tries everyone again.
    const message = err instanceof MailerError || err instanceof EmailDeliveryError ? err.message : "Couldn't connect to your email server.";
    for (const g of groups) add(g.kind, 0, g.recipients.length, message);
  }

  if (config && transport) {
    const fromName = settings.senderName.trim() || config.senderName;
    const brand = deps.brandFor(data);
    const company = companyTokenInputOf(data);
    const baseChunk = transport.sendBatch ? Math.max(1, Math.min(transport.batchLimit ?? 100, 100)) : SINGLE_CHUNK;
    try {
      let first = true;
      for (const group of groups) {
        // Firestore allows 500 writes per transaction — one marker per (recipient, celebrant).
        const chunkSize = Math.max(1, Math.min(baseChunk, Math.floor(400 / Math.max(1, group.celebrants.length))));
        for (let i = 0; i < group.recipients.length; i += chunkSize) {
          const claimed = await claim(tenantId, group, group.recipients.slice(i, i + chunkSize));
          if (claimed.length === 0) continue;
          if (!first) await sleep(transport.sendBatch ? BATCH_GAP_MS : SINGLE_GAP_MS);
          first = false;
          const reservation = await reserveEmails(tenantId, claimed.length, { provider: config.provider, partial: true });
          // Past the plan's allowance: recorded as failed, so a later run (or a bigger plan) picks them up.
          const over = claimed.splice(reservation.granted);
          if (over.length) {
            await record(tenantId, group, over.map((recipient) => ({ recipient, messageId: null, error: reservation.message })));
            add(group.kind, 0, over.length, reservation.message);
          }
          if (claimed.length === 0) continue;
          const emails = claimed.map((r) => buildEmail(settings, group, r, { tenantId, origin, fromName, config: config!, brand, company }));
          // New for every send attempt (the retries inside deliver() reuse it): Resend refuses a key
          // it saw in the last 24 hours with different content — e.g. after "Reset this day" and a new design.
          const idempotencyKey = `ann-${randomUUID()}`;
          const results = await deliver(transport, emails, idempotencyKey);
          await record(
            tenantId,
            group,
            results.map((res, j) => ({ recipient: claimed[j]!, ...res })),
          );
          const failed = results.filter((r) => r.error);
          await releaseEmails(reservation, failed.length);
          add(group.kind, results.length - failed.length, failed.length, failed[0]?.error ?? null);
        }
      }
    } finally {
      transport.close();
    }
  }

  // One summary row per type for the log and Analytics (adding up earlier runs of the same day).
  const at = new Date().toISOString();
  let entries: AutomationLogEntry[] = [];
  await deps.updateData(tenantId, (fresh) => {
    entries = summarizeByKind(groups)
      .filter((g) => counts.has(g.kind))
      .map((g) => {
        const c = counts.get(g.kind)!;
        const previous = (fresh.automationLog ?? []).find((e) => e.key === `${g.kind}:${g.sendDay}:summary`);
        const entry = announcementSummary({ kind: g.kind, sendDay: g.sendDay, celebrants: g.allCelebrants }, { sent: c.sent, failed: c.failed, simulated: false }, previous, at);
        return c.error && c.failed ? { ...entry, error: `${c.failed} not sent: ${c.error}` } : entry;
      });
    fresh.automationLog = mergeLog(fresh.automationLog, entries);
  });
  return entries;
}

function buildEmail(
  settings: AutomationSettings,
  group: AnnouncementGroup,
  recipient: MailerContact,
  ctx: { tenantId: string; origin: string; fromName: string; config: EmailConfigView; brand: EmailBrand; company: { name: string; address: string } },
): OutgoingEmail {
  const token = createUnsubscribeToken(ctx.tenantId, recipient.id);
  const unsubscribeUrl = token ? `${ctx.origin}/mailer/unsubscribe?t=${encodeURIComponent(token)}` : null;
  const content = announcementEmailFor(settings, group, recipient, ctx.fromName, ctx.company.name);
  const rendered = renderEmail(group.kind, content, tokenValuesFor(recipient, null, ctx.fromName, ctx.company), { unsubscribeUrl, brand: ctx.brand });
  return {
    from: { name: ctx.fromName, address: ctx.config.fromEmail },
    replyTo: ctx.config.replyToEmail ? { name: ctx.config.replyToName, address: ctx.config.replyToEmail } : null,
    to: recipient.email,
    subject: rendered.subject,
    html: rendered.html,
    // The plain-text version goes along with the HTML.
    text: rendered.text,
    headers: unsubscribeUrl ? { "List-Unsubscribe": `<${unsubscribeUrl}>` } : undefined,
  };
}

/** Testing aid: forgets every team announcement sent for `date` (so they can be sent again). */
export async function forgetAnnouncementsOn(tenantId: string, date: string): Promise<number> {
  const snap = await logCol(tenantId).where("date", "==", date).get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = mailerFirestore().batch();
    for (const doc of snap.docs.slice(i, i + 400)) batch.delete(doc.ref);
    await batch.commit();
  }
  return snap.size;
}

/** "Run now" preview in live mode: what would be sent, already-sent people left out. */
export async function previewAnnouncementsLive(data: MailerData, tenantId: string, date: string): Promise<AutomationPreview> {
  const holidays = await holidaysAround(tenantId, date);
  const handled = await handledKeys(tenantId, date);
  return buildAutomationPreview(data, automationSettingsOf(data), date, holidays, (k) => handled.has(k));
}
