import type { MailerCampaignInput, MailerContact, MailerList } from "@/types/mailer";
import type { TokenValues } from "@/lib/mailer/tokens";

/**
 * Resend Broadcast sending for group campaigns — pure rules, shared by the
 * server (services/mailer/resend-broadcast.ts), the send dialog and
 * tests/mailer-broadcast.cjs.
 *
 * How it fits together: each EveryMoment List (a "group") gets its own
 * Resend Audience under the company's own Resend sender. Before a send the
 * List is synced to its Audience (EveryMoment is the source of truth), then
 * one Broadcast is created for that Audience and Resend delivers it to
 * everyone in it. The email is the same HTML for all, so per-person tokens
 * become Resend's own placeholders, and the unsubscribe link is Resend's.
 */

/** Broadcasts can reach a larger group than the one-by-one send (plan limits still apply). */
export const MAX_BROADCAST_RECIPIENTS = 5000;

/** Resend's contact placeholders (filled in per recipient by Resend at send time). */
export const RESEND_PLACEHOLDERS = {
  firstName: "{{{FIRST_NAME|friend}}}",
  lastName: "{{{LAST_NAME}}}",
  email: "{{{EMAIL}}}",
  unsubscribeUrl: "{{{RESEND_UNSUBSCRIBE_URL}}}",
} as const;

/**
 * Stand-ins rendered through the normal email template, then swapped for the
 * placeholders above. They're plain letters (and an https URL) so the
 * renderer's escaping and URL checks leave them untouched.
 */
const SENTINELS = {
  firstName: "EMBCASTFIRSTNAMEX",
  lastName: "EMBCASTLASTNAMEX",
  email: "EMBCASTEMAILX",
  unsubscribeUrl: "https://unsubscribe.everymoment-broadcast.invalid/link",
} as const;

export const BROADCAST_UNSUBSCRIBE_SENTINEL = SENTINELS.unsubscribeUrl;

/** Token values for rendering a broadcast: contact tokens become sentinels, the rest stay as given. */
export function broadcastTokenValues(base: TokenValues): TokenValues {
  return {
    ...base,
    first_name: SENTINELS.firstName,
    last_name: SENTINELS.lastName,
    full_name: `${SENTINELS.firstName} ${SENTINELS.lastName}`,
    email: SENTINELS.email,
  };
}

/** Swaps the sentinels in rendered HTML/text for Resend's placeholders. */
export function toBroadcastContent(text: string): string {
  return text
    .split(SENTINELS.unsubscribeUrl)
    .join(RESEND_PLACEHOLDERS.unsubscribeUrl)
    .split(SENTINELS.firstName)
    .join(RESEND_PLACEHOLDERS.firstName)
    .split(SENTINELS.lastName)
    .join(RESEND_PLACEHOLDERS.lastName)
    .split(SENTINELS.email)
    .join(RESEND_PLACEHOLDERS.email);
}

const CONTACT_TOKEN_RE = /\{\{\s*(first_name|last_name|full_name|email)\s*\}\}/i;
const COMPANY_TOKEN_RE = /\{\{\s*company\s*\}\}/i;

type BroadcastCampaign = Pick<MailerCampaignInput, "audience" | "subject" | "preheader" | "body" | "ctaLabel" | "ctaUrl"> &
  Partial<Pick<MailerCampaignInput, "html">>;

/**
 * Why this campaign can't go out as a Broadcast, or null when it can.
 * A Broadcast goes to one Resend Audience, so the campaign must target
 * exactly one List and no individually picked contacts.
 */
export function broadcastBlocker(campaign: BroadcastCampaign, lists: readonly Pick<MailerList, "id">[]): string | null {
  const { listIds, contactIds } = campaign.audience;
  if (contactIds.length > 0 || listIds.length !== 1) {
    return "Broadcast sends to one group: pick exactly one List as the audience (no individually picked contacts).";
  }
  if (!lists.some((l) => l.id === listIds[0])) return "That List no longer exists.";
  if (CONTACT_TOKEN_RE.test(campaign.subject)) {
    return "A Broadcast subject is the same for everyone — remove {{first_name}} / {{last_name}} / {{email}} from the subject (they still work in the message).";
  }
  const content = [campaign.subject, campaign.preheader, campaign.body, campaign.ctaLabel, campaign.ctaUrl, campaign.html ?? ""].join("\n");
  if (COMPANY_TOKEN_RE.test(content)) {
    return "{{company}} can't be filled in per person in a Broadcast — remove it, or send one by one.";
  }
  return null;
}

/** What EveryMoment wants in the Audience: one entry per subscribed contact (emails are unique). */
export interface DesiredAudienceContact {
  email: string;
  firstName: string;
  lastName: string;
}

/** A contact as Resend lists it. */
export interface RemoteAudienceContact {
  id: string;
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  unsubscribed?: boolean | null;
}

export function desiredAudience(recipients: readonly Pick<MailerContact, "email" | "firstName" | "lastName">[]): DesiredAudienceContact[] {
  const seen = new Set<string>();
  const out: DesiredAudienceContact[] = [];
  for (const c of recipients) {
    const email = c.email.trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    out.push({ email, firstName: c.firstName.trim(), lastName: c.lastName.trim() });
  }
  return out;
}

/**
 * Stable summary of an Audience's wanted contents. Stored after a full sync
 * and compared before sending, so a List edited since its last sync is
 * synced again first.
 */
export function audienceFingerprint(desired: readonly DesiredAudienceContact[]): string {
  const lines = desired.map((d) => `${d.email}\u0001${d.firstName}\u0001${d.lastName}`).sort();
  // FNV-1a over the joined lines, twice with different seeds → 16 hex chars. Not security, just change detection.
  const text = lines.join("\u0002");
  const hash = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  };
  return `${desired.length}:${hash(0x811c9dc5)}${hash(0x01234567)}`;
}

export type AudienceOp =
  | { type: "create"; email: string; firstName: string; lastName: string }
  | { type: "update"; id: string; email: string; firstName: string; lastName: string }
  | { type: "remove"; id: string; email: string };

export interface AudienceSyncPlan {
  /** Unsubscribed in Resend (via its link) but still subscribed here — mark them unsubscribed in EveryMoment. */
  unsubscribedInResend: string[];
  /** What's left to want once those are taken out. */
  desired: DesiredAudienceContact[];
  ops: AudienceOp[];
}

/**
 * Compares what EveryMoment wants with what the Audience holds. An
 * unsubscribe made through Resend's link always wins: that person is never
 * re-added, and EveryMoment marks them unsubscribed too. Anyone in the
 * Audience EveryMoment doesn't want there (left the List, unsubscribed
 * here, deleted) is removed.
 */
export function planAudienceSync(desiredIn: readonly DesiredAudienceContact[], remote: readonly RemoteAudienceContact[]): AudienceSyncPlan {
  const remoteByEmail = new Map<string, RemoteAudienceContact>();
  for (const r of remote) remoteByEmail.set(r.email.trim().toLowerCase(), r);

  const unsubscribedInResend: string[] = [];
  const desired: DesiredAudienceContact[] = [];
  for (const d of desiredIn) {
    if (remoteByEmail.get(d.email)?.unsubscribed) unsubscribedInResend.push(d.email);
    else desired.push(d);
  }

  const wanted = new Map(desired.map((d) => [d.email, d]));
  const ops: AudienceOp[] = [];
  for (const d of desired) {
    const r = remoteByEmail.get(d.email);
    if (!r) ops.push({ type: "create", ...d });
    else if ((r.first_name ?? "") !== d.firstName || (r.last_name ?? "") !== d.lastName) ops.push({ type: "update", id: r.id, ...d });
  }
  for (const [email, r] of remoteByEmail) {
    // Unsubscribed people stay in the Audience (Resend skips them) so their choice is remembered.
    if (!wanted.has(email) && !r.unsubscribed) ops.push({ type: "remove", id: r.id, email });
  }
  return { unsubscribedInResend, desired, ops };
}
