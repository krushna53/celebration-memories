import type {
  AnnouncementOptions,
  AnnouncementSchedule,
  AutomationKind,
  AutomationLogEntry,
  AutomationPreview,
  AutomationSettings,
  MailerContact,
  MailerData,
  MailerEmailContent,
} from "@/types/mailer";
import { contactDisplayName, isValidEmail } from "@/lib/mailer/email";
import { addDays, occursOn, planAutomations, yearsSince } from "@/lib/mailer/automations";

/**
 * Team announcements (Automations → "Birthday team announcement" /
 * "Anniversary team announcement"): on a colleague's birthday or work
 * anniversary, everyone else gets one email inviting them to celebrate.
 * Pure rules, shared by mock mode (simulated in the browser) and live mode
 * (services/mailer/live-mailer.ts sends for real).
 *
 * - Several birthdays on the same day become one email listing everyone
 *   ("Rahul & Priya"). If a celebration is added later the same day, the
 *   people already told get one more email about just the new name(s).
 * - The people being celebrated never get the announcement about
 *   themselves (they get their own greeting).
 * - Every (recipient, celebrated person) pair has a send key
 *   "<kind>:<send day>:<recipient email>:<celebrant id>"; a key that's
 *   already been handled is never sent again, however often the job or
 *   "Run now" runs that day — nobody hears about the same person twice.
 * - A celebration on a Sunday or a company holiday (Holiday Calendar) is
 *   announced on the next working day, or skipped — the company's choice.
 */

export const ANNOUNCEMENT_KINDS = ["birthday_announcement", "anniversary_announcement"] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];

export function isAnnouncementKind(kind: unknown): kind is AnnouncementKind {
  return kind === "birthday_announcement" || kind === "anniversary_announcement";
}

/** Contact roles that count as "employees" for the "All employees" audience. */
export const EMPLOYEE_ROLES = ["employee", "hr", "manager", "admin"] as const;

export const DEFAULT_SEND_AT = "09:30";
/** Send-at choices: every half hour from 06:00 to 20:00 India time (the daily job runs every 30 minutes). */
export const SEND_AT_OPTIONS: string[] = Array.from({ length: 29 }, (_, i) => {
  const minutes = 6 * 60 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

/** How long mock mode remembers send keys (live mode keeps them in Firestore). */
const SENT_KEY_DAYS = 45;

export const ANNOUNCEMENT_TOKENS = [
  { token: "celebrant_names", label: "Everyone being celebrated (\"Rahul Sharma & Priya Singh\")" },
  { token: "celebrant_first_name", label: "Their first names (\"Rahul & Priya\")" },
  { token: "department", label: "Their department(s)" },
  { token: "years", label: "Years with the company (anniversary only)" },
  { token: "celebration_time", label: "Celebration time" },
  { token: "location", label: "Celebration place" },
  { token: "meeting_link", label: "Online meeting link" },
  { token: "recipient_first_name", label: "The reader's first name" },
  { token: "sender_name", label: "From name" },
  { token: "company_name", label: "Your company name" },
] as const;

export type AnnouncementToken = (typeof ANNOUNCEMENT_TOKENS)[number]["token"];

const DEFAULT_CONTENT: Record<AnnouncementKind, MailerEmailContent> = {
  birthday_announcement: {
    subject: "It's {{celebrant_names}}'s birthday today",
    preheader: "Let's all wish them together",
    body:
      "Hi {{recipient_first_name}},\n\nToday is the birthday of our team member {{celebrant_names}}.\nLet's all come together and wish them!\n\nCelebration: {{celebration_time}}, {{location}}\nJoin online: {{meeting_link}}\n\nPlease join on time.\n\nRegards,\n{{sender_name}}",
    ctaLabel: "",
    ctaUrl: "",
    style: "personal",
  },
  anniversary_announcement: {
    subject: "{{celebrant_names}} completes {{years}} years with us today",
    preheader: "Let's all congratulate them together",
    body:
      "Hi {{recipient_first_name}},\n\nToday {{celebrant_names}} completes {{years}} years with us.\nLet's all come together to congratulate them and thank them for their work.\n\nCelebration: {{celebration_time}}, {{location}}\nJoin online: {{meeting_link}}\n\nRegards,\n{{sender_name}}",
    ctaLabel: "",
    ctaUrl: "",
    style: "personal",
  },
};

export function defaultAnnouncementContent(kind: AnnouncementKind): MailerEmailContent {
  return { ...DEFAULT_CONTENT[kind] };
}

export function defaultAnnouncementOptions(): AnnouncementOptions {
  return { audience: { type: "all", listId: null }, celebrationTime: "", location: "", meetingLink: "" };
}

export function defaultAnnouncementSchedule(): AnnouncementSchedule {
  return { sendAt: DEFAULT_SEND_AT, nonWorkingDay: "next_working_day", companyName: "" };
}

/** Cleans saved/sent options (anything odd falls back to the default). */
export function cleanAnnouncementOptions(input: unknown, listIds: ReadonlySet<string>): AnnouncementOptions {
  const o = (input ?? {}) as Partial<AnnouncementOptions>;
  const listId = typeof o.audience?.listId === "string" && listIds.has(o.audience.listId) ? o.audience.listId : null;
  const link = typeof o.meetingLink === "string" ? o.meetingLink.trim().slice(0, 500) : "";
  return {
    audience: o.audience?.type === "list" && listId ? { type: "list", listId } : { type: "all", listId: null },
    celebrationTime: typeof o.celebrationTime === "string" ? o.celebrationTime.trim().slice(0, 40) : "",
    location: typeof o.location === "string" ? o.location.trim().slice(0, 120) : "",
    meetingLink: /^https:\/\/[^\s<>"]+$/i.test(link) ? link : "",
  };
}

export function cleanAnnouncementSchedule(input: unknown): AnnouncementSchedule {
  const s = (input ?? {}) as Partial<AnnouncementSchedule>;
  return {
    sendAt: typeof s.sendAt === "string" && SEND_AT_OPTIONS.includes(s.sendAt) ? s.sendAt : DEFAULT_SEND_AT,
    nonWorkingDay: s.nonWorkingDay === "skip" ? "skip" : "next_working_day",
    companyName: typeof s.companyName === "string" ? s.companyName.trim().slice(0, 120) : "",
  };
}

/** A meeting link has to be https — anything else is rejected when saving. */
export function meetingLinkProblem(link: string): string | null {
  const value = link.trim();
  if (!value) return null;
  return /^https:\/\/[^\s<>"]+$/i.test(value) ? null : "The meeting link must start with https://";
}

// --- working days -------------------------------------------------------------

/** Sunday = 0 (calendar date, no timezone involved). */
function weekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Not a Sunday and not a company holiday. `holidays` = YYYY-MM-DD days off (optional holidays excluded). */
export function isWorkingDay(day: string, holidays: ReadonlySet<string>): boolean {
  return weekday(day) !== 0 && !holidays.has(day);
}

export function nextWorkingDay(day: string, holidays: ReadonlySet<string>): string {
  let next = addDays(day, 1);
  for (let i = 0; i < 60 && !isWorkingDay(next, holidays); i += 1) next = addDays(next, 1);
  return next;
}

/**
 * Which days' celebrations are announced on `sendDay`: that day, plus — when
 * moving to the next working day — the Sundays/holidays just before it.
 * Empty on a non-working day (those celebrations move on, or are skipped).
 */
export function celebrationDaysFor(sendDay: string, holidays: ReadonlySet<string>, mode: AnnouncementSchedule["nonWorkingDay"]): string[] {
  if (!isWorkingDay(sendDay, holidays)) return [];
  const days = [sendDay];
  if (mode === "next_working_day") {
    let prev = addDays(sendDay, -1);
    for (let i = 0; i < 14 && !isWorkingDay(prev, holidays); i += 1) {
      days.unshift(prev);
      prev = addDays(prev, -1);
    }
  }
  return days;
}

// --- planning -------------------------------------------------------------

export interface Celebrant {
  contact: MailerContact;
  /** The day being celebrated (can be before the send day, after a weekend/holiday). */
  date: string;
  /** Anniversaries: which one. */
  years: number;
}

export interface AnnouncementGroup {
  kind: AnnouncementKind;
  sendDay: string;
  /** Who this email is about: the celebrations these recipients haven't been told about yet. */
  celebrants: Celebrant[];
  /** Everyone celebrated on this day for this type (for the log and the preview). */
  allCelebrants: Celebrant[];
  /** Who gets it this run. */
  recipients: MailerContact[];
  /** People already told about every celebration — counted on the first group of each type only. */
  alreadySent: number;
}

export function announcementKey(kind: AnnouncementKind, sendDay: string, email: string, celebrantId: string): string {
  return `${kind}:${sendDay}:${email.toLowerCase()}:${celebrantId}`;
}

/** The announcement settings, with defaults for anything missing. */
export function announcementOptionsOf(settings: AutomationSettings, kind: AnnouncementKind): AnnouncementOptions {
  return { ...defaultAnnouncementOptions(), ...settings.rules[kind].announcement };
}

/** Everyone the announcement can go to (before taking the celebrants out). */
export function announcementAudience(data: Pick<MailerData, "contacts" | "lists">, options: AnnouncementOptions): MailerContact[] {
  let pool: MailerContact[];
  if (options.audience.type === "list") {
    const list = data.lists.find((l) => l.id === options.audience.listId);
    const ids = new Set(list?.contactIds ?? []);
    pool = data.contacts.filter((c) => ids.has(c.id));
  } else {
    pool = data.contacts.filter((c) => c.roles.some((r) => (EMPLOYEE_ROLES as readonly string[]).includes(r)));
  }
  const seen = new Set<string>();
  return pool.filter((c) => {
    const email = c.email.toLowerCase();
    if (!c.subscribed || !isValidEmail(email) || seen.has(email)) return false;
    seen.add(email);
    return true;
  });
}

export function celebrantsOn(data: Pick<MailerData, "contacts">, kind: AnnouncementKind, days: readonly string[]): Celebrant[] {
  const out: Celebrant[] = [];
  for (const day of days) {
    for (const c of data.contacts) {
      if (kind === "birthday_announcement") {
        if (occursOn(c.dateOfBirth, day)) out.push({ contact: c, date: day, years: 0 });
      } else {
        const years = yearsSince(c.joiningDate, day);
        if (years >= 1 && occursOn(c.joiningDate, day)) out.push({ contact: c, date: day, years });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || contactDisplayName(a.contact).localeCompare(contactDisplayName(b.contact)));
}

/**
 * The team announcements due on `sendDay` (enabled types only). `isSent`
 * says whether a send key was already handled.
 */
export function planAnnouncements(
  data: Pick<MailerData, "contacts" | "lists">,
  settings: AutomationSettings,
  sendDay: string,
  holidays: ReadonlySet<string>,
  isSent: (key: string) => boolean,
): AnnouncementGroup[] {
  const schedule = settings.announcementSchedule ?? defaultAnnouncementSchedule();
  const days = celebrationDaysFor(sendDay, holidays, schedule.nonWorkingDay);
  if (days.length === 0) return [];
  const groups: AnnouncementGroup[] = [];
  for (const kind of ANNOUNCEMENT_KINDS) {
    if (!settings.rules[kind].enabled) continue;
    const celebrants = celebrantsOn(data, kind, days);
    if (celebrants.length === 0) continue;
    const celebrating = new Set(celebrants.map((c) => c.contact.id));
    const celebratingEmails = new Set(celebrants.map((c) => c.contact.email.toLowerCase()));
    const audience = announcementAudience(data, announcementOptionsOf(settings, kind)).filter(
      (c) => !celebrating.has(c.id) && !celebratingEmails.has(c.email.toLowerCase()),
    );
    // Each person hears about each celebration once: group people by what they haven't been told yet.
    const pending = new Map<string, { celebrants: Celebrant[]; recipients: MailerContact[] }>();
    let alreadySent = 0;
    for (const person of audience) {
      const untold = celebrants.filter((c) => !isSent(announcementKey(kind, sendDay, person.email, c.contact.id)));
      if (untold.length === 0) {
        alreadySent += 1;
        continue;
      }
      const signature = untold.map((c) => `${c.contact.id}@${c.date}`).join(",");
      const entry = pending.get(signature) ?? { celebrants: untold, recipients: [] };
      entry.recipients.push(person);
      pending.set(signature, entry);
    }
    if (pending.size === 0) {
      groups.push({ kind, sendDay, celebrants, allCelebrants: celebrants, recipients: [], alreadySent });
      continue;
    }
    let first = true;
    for (const entry of pending.values()) {
      groups.push({ kind, sendDay, celebrants: entry.celebrants, allCelebrants: celebrants, recipients: entry.recipients, alreadySent: first ? alreadySent : 0 });
      first = false;
    }
  }
  return groups;
}

// --- the email ----------------------------------------------------------------

/** "Rahul", "Rahul & Priya", "Rahul, Priya & Amit". */
export function joinNames(names: readonly string[]): string {
  const list = names.filter(Boolean);
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} & ${list[list.length - 1]}`;
}

export function announcementTokens(
  group: Pick<AnnouncementGroup, "kind" | "celebrants">,
  recipient: Pick<MailerContact, "firstName"> | null,
  options: AnnouncementOptions,
  schedule: AnnouncementSchedule,
  senderName: string,
): Record<AnnouncementToken, string> {
  const unique = <T>(values: T[]) => [...new Set(values)];
  const years = unique(group.celebrants.map((c) => c.years).filter((y) => y > 0));
  return {
    celebrant_names: joinNames(group.celebrants.map((c) => contactDisplayName(c.contact))),
    celebrant_first_name: joinNames(group.celebrants.map((c) => c.contact.firstName.trim() || contactDisplayName(c.contact))),
    department: joinNames(unique(group.celebrants.map((c) => (c.contact.department ?? "").trim()).filter(Boolean))),
    years: group.kind === "anniversary_announcement" ? joinNames(years.map(String)) : "",
    celebration_time: options.celebrationTime.trim(),
    location: options.location.trim(),
    meeting_link: options.meetingLink.trim(),
    recipient_first_name: recipient ? recipient.firstName.trim() || "there" : "{{first_name}}",
    sender_name: senderName.trim(),
    company_name: schedule.companyName.trim(),
  };
}

const TOKEN_RE = /\{\{\s*([a-z_]+)\s*\}\}/gi;

/** Fills the announcement tokens in one line; null when every token in it is empty (drop the line). */
function fillLine(line: string, tokens: Record<string, string>): string | null {
  let found = 0;
  let filled = 0;
  const out = line.replace(TOKEN_RE, (whole, name: string) => {
    const key = name.toLowerCase();
    if (!(key in tokens)) return whole;
    found += 1;
    const value = tokens[key] ?? "";
    if (value) filled += 1;
    return value;
  });
  if (found > 0 && filled === 0) return null;
  if (found === filled) return out;
  // Some tokens were empty: tidy the separators they leave behind ("4:30 PM, " → "4:30 PM").
  return out
    .replace(/\s*,\s*(?=,|$)/g, "")
    .replace(/^(\s*[^:]*:)\s*,\s*/, "$1 ")
    .replace(/\(\s*\)/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trimEnd();
}

/**
 * The announcement email for one reader: tokens filled, and every line whose
 * tokens are all empty (e.g. "Join online: {{meeting_link}}" with no link)
 * removed. Regular tokens ({{first_name}}…) are left for renderEmail.
 */
export function fillAnnouncement(content: MailerEmailContent, tokens: Record<AnnouncementToken, string>): MailerEmailContent {
  const map: Record<string, string> = { ...tokens };
  const body = content.body
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => fillLine(line, map))
    .filter((line): line is string => line !== null)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const oneYear = (text: string) => text.replace(/\b1 years\b/g, "1 year");
  const inline = (text: string) => oneYear((fillLine(text, map) ?? "").replace(/\s{2,}/g, " ").trim());
  return {
    subject: inline(content.subject),
    preheader: inline(content.preheader),
    body: oneYear(body),
    ctaLabel: inline(content.ctaLabel),
    ctaUrl: inline(content.ctaUrl),
    ...(content.style ? { style: content.style } : {}),
  };
}

/** Example people for previews and "Send test to me". */
export function sampleAnnouncementGroup(kind: AnnouncementKind): Pick<AnnouncementGroup, "kind" | "celebrants"> {
  return sampleGroup(kind);
}

function sampleGroup(kind: AnnouncementKind): Pick<AnnouncementGroup, "kind" | "celebrants"> {
  const person = (id: string, firstName: string, lastName: string, department: string): MailerContact => ({
    id,
    firstName,
    lastName,
    email: `${firstName.toLowerCase()}@example.com`,
    company: "",
    phone: "",
    eventIds: [],
    roles: ["employee"],
    dateOfBirth: "",
    joiningDate: "",
    department,
    subscribed: true,
    createdAt: "",
    updatedAt: "",
  });
  return {
    kind,
    celebrants: [
      { contact: person("sample-1", "Rahul", "Sharma", "Engineering"), date: "", years: kind === "anniversary_announcement" ? 3 : 0 },
      { contact: person("sample-2", "Priya", "Singh", "Design"), date: "", years: kind === "anniversary_announcement" ? 3 : 0 },
    ],
  };
}

// --- logging --------------------------------------------------------------

/** One summary row per type and send day, adding up every run of that day. */
export function announcementSummary(
  group: Pick<AnnouncementGroup, "kind" | "sendDay" | "celebrants">,
  counts: { sent: number; failed: number; simulated: boolean },
  previous: AutomationLogEntry | undefined,
  at: string,
): AutomationLogEntry {
  const sent = (previous?.sentCount ?? 0) + counts.sent;
  const failed = counts.failed;
  const ids = group.celebrants.map((c) => c.contact.id);
  return {
    key: `${group.kind}:${group.sendDay}:summary`,
    kind: group.kind as AutomationKind,
    contactId: ids[0] ?? "",
    contactName: joinNames(group.celebrants.map((c) => contactDisplayName(c.contact))),
    recipientEmail: `${sent + failed} ${sent + failed === 1 ? "person" : "people"}`,
    occasionDate: group.sendDay,
    status: failed > 0 && sent === 0 ? "failed" : counts.simulated ? "simulated" : "sent",
    error: failed > 0 ? `${failed} couldn't be sent — they're retried on the next run.` : null,
    at,
    celebrantIds: ids,
    recipientCount: sent + failed,
    sentCount: sent,
    failedCount: failed,
  };
}

/** Mock mode: remembers send keys, forgetting ones older than SENT_KEY_DAYS. */
export function rememberSentKeys(existing: readonly string[] | undefined, keys: readonly string[], today: string): string[] {
  const oldest = addDays(today, -SENT_KEY_DAYS);
  const keep = (existing ?? []).filter((k) => (k.split(":")[1] ?? "") >= oldest);
  return [...new Set([...keep, ...keys])];
}

/** The email one reader gets for `group` (announcement tokens filled, empty lines dropped). */
export function announcementEmailFor(
  settings: AutomationSettings,
  group: Pick<AnnouncementGroup, "kind" | "celebrants">,
  recipient: Pick<MailerContact, "firstName"> | null,
  senderName: string,
  /** The Company Profile name (lib/mailer/company.ts); falls back to the one typed on the Automations page. */
  companyName?: string,
): MailerEmailContent {
  const schedule = settings.announcementSchedule ?? defaultAnnouncementSchedule();
  const tokens = announcementTokens(
    group,
    recipient,
    announcementOptionsOf(settings, group.kind),
    companyName?.trim() ? { ...schedule, companyName } : schedule,
    senderName,
  );
  return fillAnnouncement(settings.rules[group.kind].content, tokens);
}

/** What a run on `date` would do — personal emails and team announcements — before anything is sent. */
export function buildAutomationPreview(
  data: MailerData,
  settings: AutomationSettings,
  date: string,
  holidays: ReadonlySet<string>,
  isSent: (key: string) => boolean,
): AutomationPreview {
  const personal = new Map<AutomationKind, { count: number; names: Set<string> }>();
  for (const job of planAutomations(data, date)) {
    const entry = personal.get(job.kind) ?? { count: 0, names: new Set<string>() };
    entry.count += 1;
    entry.names.add(contactDisplayName(job.celebrant));
    personal.set(job.kind, entry);
  }
  const working = isWorkingDay(date, holidays);
  const schedule = settings.announcementSchedule ?? defaultAnnouncementSchedule();
  const anyAnnouncement = ANNOUNCEMENT_KINDS.some((k) => settings.rules[k].enabled);
  let note: string | null = null;
  if (anyAnnouncement && !working) {
    const why = weekday(date) === 0 ? "a Sunday" : "a company holiday";
    note =
      schedule.nonWorkingDay === "skip"
        ? `This is ${why} — team announcements for it are skipped.`
        : `This is ${why} — its team announcements go out on the next working day.`;
  }
  return {
    date,
    workingDay: working,
    nextWorkingDay: working ? null : nextWorkingDay(date, holidays),
    personal: [...personal].map(([kind, v]) => ({ kind, count: v.count, names: [...v.names] })),
    announcements: summarizeByKind(planAnnouncements(data, settings, date, holidays, isSent)).map((g) => ({
      kind: g.kind,
      celebrants: g.allCelebrants.map((c) => ({ name: contactDisplayName(c.contact), date: c.date, years: c.years })),
      recipientCount: g.recipientCount,
      alreadySent: g.alreadySent,
    })),
    note,
  };
}

/** One line per type: everyone celebrated, how many get an email now, how many were already told. */
export function summarizeByKind(groups: readonly AnnouncementGroup[]): {
  kind: AnnouncementKind;
  sendDay: string;
  allCelebrants: Celebrant[];
  recipientCount: number;
  alreadySent: number;
}[] {
  const out = new Map<AnnouncementKind, { kind: AnnouncementKind; sendDay: string; allCelebrants: Celebrant[]; recipientCount: number; alreadySent: number }>();
  for (const g of groups) {
    const entry = out.get(g.kind) ?? { kind: g.kind, sendDay: g.sendDay, allCelebrants: g.allCelebrants, recipientCount: 0, alreadySent: 0 };
    entry.recipientCount += g.recipients.length;
    entry.alreadySent += g.alreadySent;
    out.set(g.kind, entry);
  }
  return [...out.values()];
}

/**
 * Fills {{tokens}} in multi-line text the same way announcements do: a line
 * whose tokens are all empty is dropped, partly-filled lines are tidied.
 */
export function fillTemplateText(text: string, tokens: Record<string, string>): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => fillLine(line, tokens))
    .filter((line): line is string => line !== null)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\b1 years\b/g, "1 year")
    .trim();
}
