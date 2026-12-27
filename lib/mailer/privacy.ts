import type { AutomationLogEntry, ContactPermission, MailerContact, MailerData, MailerOptOut } from "@/types/mailer";
import { PERMISSION_BASES } from "@/types/mailer";
import { celebrantsOn, joinNames } from "@/lib/mailer/announcements";
import { isValidCalendarDate, todayIn } from "@/lib/mailer/automations";
import { contactDisplayName, normalizeEmail } from "@/lib/mailer/email";

/**
 * Privacy rules for the Mailer's data (pure — both modes run them):
 * the do-not-email list, permission records, and finding / erasing /
 * exporting one person everywhere they appear. The live-only places
 * (announcement log, social posts) are in services/mailer/person-data.ts.
 */

export const ERASED_NAME = "Deleted contact";

/** What erasing left for a human to do: public posts that are still on LinkedIn / Instagram. */
export interface EraseResult {
  found: boolean;
  livePosts: string[];
}

/** Everything held about one person — downloaded as a JSON file. */
export interface PersonExport {
  exportedAt: string;
  email: string;
  contact: (Omit<MailerContact, "id" | "eventIds" | "permission"> & { events: string[]; lists: string[] }) | null;
  permission: ContactPermission | null;
  /** When they agreed to be named in public posts, if they did. */
  publicPostsAgreedAt: string | null;
  /** When this address was put on the do-not-email list, if it is. */
  doNotEmailSince: string | null;
  /** "bounced" or "complaint" when they didn't unsubscribe themselves. */
  doNotEmailReason: string | null;
  campaigns: { name: string; subject: string; sentAt: string | null; simulated: boolean; sentTo: string; status: string; history: { type: string; at: string }[] }[];
  automaticEmails: { type: string; occasionDate: string; status: string; at: string; role: "recipient" | "celebrated" }[];
  /** Live mode only. */
  socialPosts: { type: string; date: string; status: string; links: string[] }[];
}

// --- do-not-email list ------------------------------------------------------

export function isOptedOut(data: MailerData, email: string): boolean {
  const e = normalizeEmail(email);
  return (data.optOuts ?? []).some((o) => o.email === e);
}

export function addOptOut(data: MailerData, email: string, at: string, reason?: MailerOptOut["reason"]): void {
  const e = normalizeEmail(email);
  if (!e) return;
  const existing = (data.optOuts ?? []).find((o) => o.email === e);
  if (existing) {
    // A spam report outranks a bounce: coming back then takes the person's own request.
    if (reason === "complaint" && existing.reason === "bounced") existing.reason = reason;
    return;
  }
  data.optOuts = [...(data.optOuts ?? []), { email: e, at, ...(reason ? { reason } : {}) }];
}

export function removeOptOut(data: MailerData, email: string): void {
  const e = normalizeEmail(email);
  data.optOuts = (data.optOuts ?? []).filter((o) => o.email !== e);
}

/** Keeps the list and the contacts in step: every unsubscribed contact is on it, everyone on it is unsubscribed. */
export function syncOptOuts(data: MailerData): void {
  for (const c of data.contacts) if (!c.subscribed) addOptOut(data, c.email, c.updatedAt);
  const out = new Set((data.optOuts ?? []).map((o) => o.email));
  for (const c of data.contacts) if (out.has(c.email)) c.subscribed = false;
}

// --- permission records -------------------------------------------------------

/** A valid permission record, or undefined when nothing usable was given. */
export function cleanPermission(value: unknown, now: string): ContactPermission | undefined {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;
  const basis = PERMISSION_BASES.find((b) => b.basis === v.basis)?.basis;
  if (!basis) return undefined;
  const today = now.slice(0, 10);
  const date = typeof v.date === "string" && isValidCalendarDate(v.date) ? v.date : today;
  return { basis, source: typeof v.source === "string" ? v.source.trim().slice(0, 200) : "", date, recordedAt: now };
}

// --- public posts ---------------------------------------------------------------

export const agreedToPublicPosts = (c: MailerContact): boolean => Boolean(c.publicPostsAgreedAt);

/** Who has a birthday or work anniversary on `date` but isn't in the posts, because they haven't agreed to be named. */
export function leftOutOfPosts(data: Pick<MailerData, "contacts">, date: string): { id: string; name: string }[] {
  const people = (["birthday_announcement", "anniversary_announcement"] as const).flatMap((kind) => celebrantsOn(data, kind, [date])).map((p) => p.contact);
  return [...new Map(people.filter((c) => !agreedToPublicPosts(c)).map((c) => [c.id, { id: c.id, name: contactDisplayName(c) }])).values()];
}

// --- deleting old data ------------------------------------------------------------

/** Months an admin can choose. Nothing under a year: some laws expect a year of records. */
export const RETENTION_MONTHS = [12, 24, 36] as const;
export const EXPIRED_NAME = "Removed (old data)";

/** The first day that's still kept (India time), or null when old data is kept for good. */
export function retentionCutoff(months: number | undefined, nowMs: number): string | null {
  if (!(RETENTION_MONTHS as readonly number[]).includes(months ?? 0)) return null;
  const [y, m, d] = todayIn(nowMs).split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m - months!, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - months!, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

const isOld = (at: string | null, cutoff: string) => Boolean(at) && todayIn(Date.parse(at!)) < cutoff;

/** How many sent campaigns still name people and are older than `cutoff`. */
export function campaignsToExpire(data: Pick<MailerData, "campaigns">, cutoff: string): number {
  return data.campaigns.filter((c) => c.status === "sent" && isOld(c.sentAt, cutoff) && c.recipients.some((r) => r.name !== EXPIRED_NAME)).length;
}

/** Forgets who got campaigns sent before `cutoff` (their totals stay) and drops old log rows. Contacts and opt-outs aren't touched. */
export function expireOldData(data: MailerData, cutoff: string): void {
  for (const c of data.campaigns) {
    if (c.status !== "sent" || !isOld(c.sentAt, cutoff)) continue;
    c.audience.contactIds = [];
    c.recipients.forEach((r, i) => Object.assign(r, { contactId: `removed-${i}`, name: EXPIRED_NAME, email: "", providerMessageId: null, error: null }));
  }
  data.automationLog = data.automationLog?.filter((e) => !isOld(e.at, cutoff));
  data.announcementSent = data.announcementSent?.filter((key) => (key.split(":")[1] ?? "") >= cutoff);
}

// --- one person, everywhere -----------------------------------------------------

export interface PersonKeys {
  email: string;
  /** Every address this person was emailed at. */
  emails: Set<string>;
  /** Their contact ids (more than one when they were deleted and added again). */
  ids: Set<string>;
}

/**
 * Who `email` is in this data. Old campaigns also remember an address a
 * contact used to have, so ids come from them too — unless that id is a
 * contact who now has a different address: that's treated as someone else, so
 * asking for a mistyped old address can't erase the wrong person.
 */
export function findPerson(data: MailerData, email: string): PersonKeys {
  const main = normalizeEmail(email);
  const current = new Map(data.contacts.map((c) => [c.id, c.email]));
  const inUse = new Set(data.contacts.map((c) => c.email));
  const recipients = data.campaigns.flatMap((c) => c.recipients);
  const ids = new Set<string>(data.contacts.filter((c) => c.email === main).map((c) => c.id));
  const own = (id: string) => (current.get(id) ?? main) === main;
  if (main) {
    for (const r of recipients) if (r.email === main && own(r.contactId)) ids.add(r.contactId);
    for (const e of data.automationLog ?? []) {
      if (e.recipientEmail === main && (e.kind === "birthday" || e.kind === "work_anniversary") && own(e.contactId)) ids.add(e.contactId);
    }
  }
  const emails = new Set<string>(main ? [main] : []);
  for (const r of recipients) if (ids.has(r.contactId) && r.email && !inUse.has(r.email)) emails.add(r.email);
  return { email: main, emails, ids };
}

const celebrates = (e: AutomationLogEntry, p: PersonKeys) => p.ids.has(e.contactId) || (e.celebrantIds ?? []).some((id) => p.ids.has(id));

/** Removes the person from contacts, lists, drafts, sent campaigns and the automation log. Counts stay right. */
export function erasePersonFrom(data: MailerData, person: PersonKeys): boolean {
  // Before they go: an opt-out from older data is only on the contact.
  syncOptOuts(data);
  let found = false;
  const keep = (id: string) => !person.ids.has(id);
  const names = new Map(data.contacts.filter((c) => keep(c.id)).map((c) => [c.id, contactDisplayName(c)]));

  const before = data.contacts.length;
  data.contacts = data.contacts.filter((c) => keep(c.id));
  if (data.contacts.length !== before) found = true;
  for (const list of data.lists) list.contactIds = list.contactIds.filter(keep);

  for (const campaign of data.campaigns) {
    campaign.audience.contactIds = campaign.audience.contactIds.filter(keep);
    for (const r of campaign.recipients) {
      if (!person.ids.has(r.contactId) && !person.emails.has(r.email)) continue;
      found = true;
      Object.assign(r, { email: "", name: ERASED_NAME, providerMessageId: null, error: null });
    }
  }

  for (const e of data.automationLog ?? []) {
    if (person.emails.has(e.recipientEmail)) {
      found = true;
      e.recipientEmail = "";
      e.error = null; // mail servers repeat the address in their errors
    }
    if (!celebrates(e, person)) continue;
    found = true;
    // A team announcement's row names everyone celebrated that day: keep the colleagues who are still contacts.
    e.contactName = e.celebrantIds ? joinNames(e.celebrantIds.map((id) => names.get(id) ?? ERASED_NAME)) : ERASED_NAME;
  }

  // "<kind>:<day>:<email>:<contact id>"
  data.announcementSent = data.announcementSent?.filter((key) => {
    const [, , email = "", id = ""] = key.split(":");
    return !person.emails.has(email) && keep(id);
  });
  return found;
}

/** Everything about the person in the Mailer data — and nothing about anybody else. */
export function exportPersonFrom(data: MailerData, person: PersonKeys, now: string): PersonExport {
  const contact = data.contacts.find((c) => person.ids.has(c.id)) ?? null;
  const events = new Map(data.events.map((e) => [e.id, e.name]));
  let details: PersonExport["contact"] = null;
  if (contact) {
    const { firstName, lastName, email, company, phone, roles, dateOfBirth, joiningDate, department, subscribed, createdAt, updatedAt } = contact;
    details = {
      firstName, lastName, email, company, phone, roles, dateOfBirth, joiningDate, department, subscribed, createdAt, updatedAt,
      events: contact.eventIds.map((e) => events.get(e)).filter((n): n is string => Boolean(n)),
      lists: data.lists.filter((l) => l.contactIds.includes(contact.id)).map((l) => l.name),
    };
  }
  return {
    exportedAt: now,
    email: person.email,
    contact: details,
    permission: contact?.permission ?? null,
    publicPostsAgreedAt: contact?.publicPostsAgreedAt ?? null,
    doNotEmailSince: (data.optOuts ?? []).find((o) => o.email === person.email)?.at ?? null,
    doNotEmailReason: (data.optOuts ?? []).find((o) => o.email === person.email)?.reason ?? null,
    campaigns: data.campaigns.flatMap((c) =>
      c.recipients
        .filter((r) => person.ids.has(r.contactId) || person.emails.has(r.email))
        .map((r) => ({ name: c.name, subject: c.subject, sentAt: c.sentAt, simulated: c.simulated, sentTo: r.email, status: r.status, history: r.events })),
    ),
    automaticEmails: (data.automationLog ?? []).flatMap((e) => {
      const recipient = person.emails.has(e.recipientEmail);
      if (!recipient && !celebrates(e, person)) return [];
      return [{ type: e.kind, occasionDate: e.occasionDate, status: e.status, at: e.at, role: recipient ? ("recipient" as const) : ("celebrated" as const) }];
    }),
    socialPosts: [],
  };
}

export function personExportIsEmpty(e: PersonExport): boolean {
  return !e.contact && !e.doNotEmailSince && !e.campaigns.length && !e.automaticEmails.length && !e.socialPosts.length;
}
