import "server-only";
import { Resend } from "resend";

import type { CampaignRecipient, MailerContact, MailerData, MailerEvent } from "@/types/mailer";
import { MailerError } from "@/features/mailer/repository/types";
import { resolveAudience } from "@/lib/mailer/audience";
import { contactDisplayName } from "@/lib/mailer/email";
import { renderEmail } from "@/lib/mailer/email-html";
import { tokenValuesFor } from "@/lib/mailer/tokens";
import { isRestrictedKeyError, sanitizeResendError, type ResendErrorLike } from "@/lib/mailer/email-config/resend-errors";
import {
  audienceFingerprint,
  BROADCAST_UNSUBSCRIBE_SENTINEL,
  broadcastBlocker,
  broadcastTokenValues,
  desiredAudience,
  MAX_BROADCAST_RECIPIENTS,
  planAudienceSync,
  toBroadcastContent,
  type AudienceOp,
  type RemoteAudienceContact,
} from "@/lib/mailer/broadcast";
import { EmailConfigError, loadResendApiKey } from "@/services/mailer-email-config/store";
import { releaseEmails, reserveEmailsIn } from "@/services/mailer/plan-usage";
import { companyTokenInputOf } from "@/lib/mailer/company";
import { guard, liveBrand, readMailerData, resolveSender, withMailerData } from "@/services/mailer/live-mailer";

/**
 * Group campaigns sent as one Resend Broadcast (rules: lib/mailer/broadcast.ts).
 *
 * 1. syncListToResendLive — keeps a List's Resend Audience equal to the
 *    List's subscribed contacts. Resend adds contacts one request at a time
 *    (and rate-limits them), so each call does as much as fits in
 *    SYNC_BUDGET_MS and reports what's left; the browser calls again until
 *    it's done. Unsubscribes made through Resend's link come back here.
 * 2. sendCampaignBroadcastLive — checks the Audience is in sync, claims the
 *    campaign (so it can't be sent twice), creates the Broadcast and sends it.
 *
 * Uses the company's own Resend API key (its Email Settings), never the
 * platform's RESEND_API_KEY.
 */

/** Stays well inside a serverless function's time limit; the browser just calls again. */
const SYNC_BUDGET_MS = 7000;
/** Resend's default API rate limit is a few requests a second — stay under it. */
const REQUEST_GAP_MS = 550;

type ResendResult<T> = { data: T | null; error: ResendErrorLike | null };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function resendFail(error: unknown): never {
  // A Sending-access key can send single emails but not manage Audiences/Broadcasts.
  if (isRestrictedKeyError(error as ResendErrorLike)) {
    throw new MailerError(
      "This Resend API key only has Sending access. Broadcasts need a Full access key: create one in Resend → API Keys, then paste it into this sender in Email Settings and save.",
    );
  }
  throw new MailerError(sanitizeResendError(error).message);
}

function isNotFound(error: ResendErrorLike | null): boolean {
  return Boolean(error) && (error!.name === "not_found" || error!.statusCode === 404);
}

/** One Resend request; a rate-limit answer is waited out and retried a couple of times. */
async function call<T>(run: () => Promise<ResendResult<T>>): Promise<ResendResult<T>> {
  for (let attempt = 0; ; attempt += 1) {
    let result: ResendResult<T>;
    try {
      result = await run();
    } catch (err) {
      return resendFail(err);
    }
    if (result.error?.name === "rate_limit_exceeded" && attempt < 3) {
      await sleep(1100 * (attempt + 1));
      continue;
    }
    return result;
  }
}

async function openResend(tenantId: string, senderId: unknown) {
  if (senderId !== null && senderId !== undefined && typeof senderId !== "string") throw new MailerError("Pick who the campaign is sent from.");
  const config = await resolveSender(tenantId, senderId ?? null);
  if (config.provider !== "resend") throw new MailerError("Broadcasts go through Resend — pick a Resend sender (Email Settings → Resend).");
  let apiKey: string;
  try {
    ({ apiKey } = await loadResendApiKey(tenantId, config.id));
  } catch (err) {
    throw new MailerError(err instanceof EmailConfigError ? err.message : "Couldn't open your Resend settings.");
  }
  return { config, resend: new Resend(apiKey) };
}

/** Every contact in an Audience, following Resend's pagination when it pages. */
async function listAudienceContacts(resend: Resend, audienceId: string): Promise<RemoteAudienceContact[] | "missing"> {
  const out: RemoteAudienceContact[] = [];
  let after: string | null = null;
  for (let page = 0; page < 200; page += 1) {
    const query = new URLSearchParams({ limit: "100" });
    if (after) query.set("after", after);
    const result = await call(() =>
      resend.get<{ data: RemoteAudienceContact[]; has_more?: boolean }>(`/audiences/${encodeURIComponent(audienceId)}/contacts?${query}`),
    );
    if (isNotFound(result.error)) return "missing";
    if (result.error || !result.data) return resendFail(result.error);
    const rows = result.data.data ?? [];
    out.push(...rows);
    const last = rows.at(-1);
    if (!result.data.has_more || !last) return out;
    after = last.id;
    await sleep(REQUEST_GAP_MS);
  }
  return out;
}

function subscribedListContacts(data: MailerData, listId: string): MailerContact[] {
  return resolveAudience({ contactIds: [], listIds: [listId] }, data.contacts, data.lists).recipients;
}

export interface ListSyncResult {
  done: boolean;
  /** Changes still to make in Resend (the browser calls again while this is > 0). */
  remaining: number;
  /** Subscribed contacts the Audience should hold. */
  total: number;
  /** People marked unsubscribed here because they unsubscribed through Resend's link. */
  unsubscribed: number;
}

/** Brings the List's Resend Audience in line with the List — as much as fits in one call. */
export async function syncListToResendLive(tenantId: string, listId: unknown, senderId: unknown): Promise<ListSyncResult> {
  if (typeof listId !== "string" || !listId) throw new MailerError("That List no longer exists.");
  const { config, resend } = await openResend(tenantId, senderId);
  const startedAt = Date.now();

  const snapshot = await readMailerData(tenantId);
  const list = snapshot?.lists.find((l) => l.id === listId);
  if (!snapshot || !list) throw new MailerError("That List no longer exists.");
  if (subscribedListContacts(snapshot, listId).length > MAX_BROADCAST_RECIPIENTS) {
    throw new MailerError(`A Broadcast can go to at most ${MAX_BROADCAST_RECIPIENTS.toLocaleString("en-IN")} people — split the List.`);
  }

  // The Audience: reuse the List's own, or create it (also when it was deleted in Resend, or the sender changed).
  let audienceId = list.resend?.configId === config.id ? list.resend.audienceId : null;
  let remote = audienceId ? await listAudienceContacts(resend, audienceId) : "missing";
  if (remote === "missing") {
    const created = await call(() => resend.audiences.create({ name: `EveryMoment · ${list.name}`.slice(0, 100) }));
    if (created.error || !created.data?.id) return resendFail(created.error);
    audienceId = created.data.id;
    const newId = audienceId;
    await guard(() =>
      withMailerData(tenantId, (data) => {
        const l = data.lists.find((x) => x.id === listId);
        if (l) l.resend = { configId: config.id, audienceId: newId, fingerprint: null, syncedAt: null };
      }),
    );
    remote = [];
  }
  const audience = audienceId!;

  // Unsubscribes made through Resend's link win: mark those people unsubscribed here too.
  let plan = planAudienceSync(desiredAudience(subscribedListContacts(snapshot, listId)), remote);
  let current: MailerData = snapshot;
  if (plan.unsubscribedInResend.length > 0) {
    const gone = new Set(plan.unsubscribedInResend);
    current = await guard(() =>
      withMailerData(tenantId, (data) => {
        const now = new Date().toISOString();
        for (const c of data.contacts) {
          if (c.subscribed && gone.has(c.email.trim().toLowerCase())) {
            c.subscribed = false;
            c.updatedAt = now;
          }
        }
        return structuredClone(data);
      }),
    );
    plan = planAudienceSync(desiredAudience(subscribedListContacts(current, listId)), remote);
  }

  let doneOps = 0;
  for (const op of plan.ops) {
    if (Date.now() - startedAt > SYNC_BUDGET_MS) break;
    await applyOp(resend, audience, op);
    doneOps += 1;
    await sleep(REQUEST_GAP_MS);
  }
  const remaining = plan.ops.length - doneOps;

  if (remaining === 0) {
    const fingerprint = audienceFingerprint(plan.desired);
    await guard(() =>
      withMailerData(tenantId, (data) => {
        const l = data.lists.find((x) => x.id === listId);
        if (l) l.resend = { configId: config.id, audienceId: audience, fingerprint, syncedAt: new Date().toISOString() };
      }),
    );
  }
  return { done: remaining === 0, remaining, total: plan.desired.length, unsubscribed: plan.unsubscribedInResend.length };
}

async function applyOp(resend: Resend, audienceId: string, op: AudienceOp): Promise<void> {
  if (op.type === "create") {
    const r = await call(() => resend.contacts.create({ audienceId, email: op.email, firstName: op.firstName, lastName: op.lastName, unsubscribed: false }));
    if (r.error) resendFail(r.error);
  } else if (op.type === "update") {
    const r = await call(() => resend.contacts.update({ audienceId, id: op.id, firstName: op.firstName, lastName: op.lastName }));
    if (r.error && !isNotFound(r.error)) resendFail(r.error);
  } else {
    const r = await call(() => resend.contacts.remove({ audienceId, id: op.id }));
    if (r.error && !isNotFound(r.error)) resendFail(r.error);
  }
}

/** "Name" <address>, as Resend expects. */
function formatAddress(name: string | null | undefined, address: string): string {
  const clean = (name ?? "").replace(/["\\]/g, "").trim();
  return clean ? `"${clean}" <${address}>` : address;
}

/**
 * Sends a draft campaign as one Resend Broadcast to its List's Audience.
 * The List must have been synced (syncListToResendLive) since it last changed.
 */
export async function sendCampaignBroadcastLive(tenantId: string, campaignId: unknown, senderId: unknown) {
  if (typeof campaignId !== "string" || !campaignId) throw new MailerError("That campaign no longer exists.");
  const { config, resend } = await openResend(tenantId, senderId);

  const claim = await guard(() =>
    withMailerData(tenantId, async (data, tx) => {
      const campaign = data.campaigns.find((c) => c.id === campaignId);
      if (!campaign) throw new MailerError("That campaign no longer exists.");
      if (campaign.status !== "draft") throw new MailerError("This campaign has already been sent.");
      if (!campaign.subject.trim()) throw new MailerError("Add a subject line before sending.");
      if (!campaign.body.trim() && !campaign.html?.trim()) throw new MailerError("Add a message before sending.");
      if (campaign.kind === "invitation" && !campaign.eventId) throw new MailerError("Pick the event this invitation is for.");
      const blocker = broadcastBlocker(campaign, data.lists);
      if (blocker) throw new MailerError(blocker);

      const list = data.lists.find((l) => l.id === campaign.audience.listIds[0])!;
      const { recipients } = resolveAudience(campaign.audience, data.contacts, data.lists);
      if (recipients.length === 0) throw new MailerError("No subscribed contacts in that List.");
      if (recipients.length > MAX_BROADCAST_RECIPIENTS) {
        throw new MailerError(`A Broadcast can go to at most ${MAX_BROADCAST_RECIPIENTS.toLocaleString("en-IN")} people — split the List.`);
      }
      const link = list.resend;
      if (!link || link.configId !== config.id || link.fingerprint !== audienceFingerprint(desiredAudience(recipients))) {
        throw new MailerError("The List changed since it was last synced to Resend — sync it again, then send.");
      }

      // Same transaction as the claim: the campaign is only marked sent if the plan covers everyone (services/mailer/plan-usage.ts).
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
        mode: "broadcast",
        broadcastId: null,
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
      return { campaign: structuredClone(campaign), audienceId: link.audienceId, event, brand: liveBrand(data), company: companyTokenInputOf(data), reservation };
    }),
  );

  const { campaign, audienceId, event, brand, company, reservation } = claim;
  const delivery = campaign.delivery!;
  const values = broadcastTokenValues(tokenValuesFor(null, event, delivery.fromName, company));
  const rendered = renderEmail(campaign.kind, campaign, values, {
    unsubscribeUrl: BROADCAST_UNSUBSCRIBE_SENTINEL,
    brand,
    headerLogo: campaign.showLogo !== false,
  });

  let broadcastId: string | null = null;
  let failure: string | null = null;
  // True once a send request was made whose answer never came back — Resend may have sent it, so no retry.
  let unsure = false;
  try {
    const created = await call(() =>
      resend.broadcasts.create({
        audienceId,
        name: campaign.name.slice(0, 100) || "EveryMoment campaign",
        from: formatAddress(delivery.fromName, delivery.fromEmail),
        ...(config.replyToEmail ? { replyTo: formatAddress(config.replyToName, config.replyToEmail) } : {}),
        subject: rendered.subject,
        ...(campaign.preheader.trim() ? { previewText: campaign.preheader.trim().slice(0, 150) } : {}),
        html: toBroadcastContent(rendered.html),
        text: toBroadcastContent(rendered.text),
      }),
    );
    if (created.error || !created.data?.id) resendFail(created.error);
    broadcastId = created.data!.id;
    unsure = true;
    const sent = await call(() => resend.broadcasts.send(broadcastId!));
    unsure = false;
    if (sent.error) {
      const id = broadcastId;
      await call(() => resend.broadcasts.remove(id)).catch(() => null); // don't leave a stray draft
      broadcastId = null;
      resendFail(sent.error);
    }
  } catch (err) {
    failure = err instanceof MailerError ? err.message : "Couldn't send the Broadcast through Resend.";
  }

  const at = new Date().toISOString();
  if (failure && !unsure) await releaseEmails(reservation, campaign.recipients.length);
  if (failure && !unsure) {
    // Resend refused it outright, so nobody got it: put the campaign back to a draft to fix and send again.
    await guard(() =>
      withMailerData(tenantId, (data) => {
        const c = data.campaigns.find((x) => x.id === campaign.id);
        if (!c) return;
        c.status = "draft";
        c.sentAt = null;
        c.delivery = null;
        c.recipients = [];
        c.updatedAt = at;
      }),
    );
    throw new MailerError(`Nothing was sent — ${failure}`);
  }
  if (failure) failure = `Resend didn't confirm the send (${failure}). Check the Broadcasts page in Resend before sending again.`;
  const outcome: Pick<CampaignRecipient, "status" | "providerMessageId" | "error" | "events"> = failure
    ? { status: "failed", providerMessageId: null, error: failure, events: [{ type: "failed", at }] }
    : { status: "sent", providerMessageId: broadcastId, error: null, events: [{ type: "sent", at }] };

  const saved = await guard(() =>
    withMailerData(tenantId, (data) => {
      const c = data.campaigns.find((x) => x.id === campaign.id);
      if (!c) return null;
      for (const r of c.recipients) Object.assign(r, structuredClone(outcome));
      if (c.delivery) {
        c.delivery.state = "done";
        c.delivery.finishedAt = at;
        c.delivery.broadcastId = broadcastId;
      }
      c.updatedAt = at;
      return structuredClone(c);
    }),
  );
  return saved;
}
