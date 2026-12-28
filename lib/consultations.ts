import { DEFAULT_EVENT_TIMEZONE } from "@/lib/timezone";

/**
 * Paid one-to-one calls on Google Meet. Pure (no server imports), so the page,
 * the checkout, the assistant and the tests share one set of prices and rules.
 * Why these prices: docs/consultations.md.
 */
export const CONSULTATION_PLANS = {
  starter: {
    name: "Getting Started call",
    pricePaise: 9_900,
    minutes: 60,
    badge: "Introductory price",
    summary: "See how EveryMoment works and leave knowing how to do it yourself.",
    includes: [
      "A live tour of the parts you need",
      "Which design and plan suit your event, and what they cost",
      "How guests, RSVPs and WhatsApp invitations work",
      "Your questions answered",
    ],
  },
  together: {
    name: "Build It Together",
    pricePaise: 79_900,
    minutes: 90,
    badge: null,
    summary: "Share your screen and build your own event page with us on the call.",
    includes: [
      "Everything in the Getting Started call",
      "Your page set up with your names, venue, schedule and photos",
      "Your RSVP questions and guest list added",
      "A test invitation sent before you hang up",
    ],
  },
  business: {
    name: "Business Setup",
    pricePaise: 199_900,
    minutes: 90,
    badge: null,
    summary: "For companies and event agencies: corporate events, branding and email campaigns.",
    includes: [
      "Corporate event pages, registration and check-in",
      "Your logo and brand on your events",
      "Event Mailer: sending address, contacts and first campaign",
      "Which plan fits your team",
    ],
  },
} as const;

export type ConsultationPlanId = keyof typeof CONSULTATION_PLANS;

export function isConsultationPlan(value: unknown): value is ConsultationPlanId {
  return typeof value === "string" && Object.hasOwn(CONSULTATION_PLANS, value);
}

export function consultationPrice(plan: ConsultationPlanId): string {
  return `₹${(CONSULTATION_PLANS[plan].pricePaise / 100).toLocaleString("en-IN")}`;
}

/** Calls are arranged in India time, which has no daylight saving. */
export const CONSULTATION_TIMEZONE = DEFAULT_EVENT_TIMEZONE;
const INDIA_OFFSET_MS = 5.5 * 3_600_000;
const MINUTE = 60_000;
const DAY = 86_400_000;

export const BREAK_MINUTES = 15;
const STEP_MINUTES = 30;
const NOTICE_HOURS = 12;
const DAYS_AHEAD = 14;

export interface ConsultationHours {
  /** 0 = Sunday … 6 = Saturday. */
  days: number[];
  startHour: number;
  endHour: number;
  /** "2027-01-14" */
  blockedDates: string[];
  paused: boolean;
}

export interface BusyTime {
  startsAt: string;
  blockedUntil: string;
}

export interface SlotDay {
  /** India date, "2027-01-14". */
  date: string;
  slots: string[];
}

/** Start and end of a call, and when the next one may begin. */
export function callTimes(startsAt: string, plan: ConsultationPlanId) {
  const start = Date.parse(startsAt);
  const end = start + CONSULTATION_PLANS[plan].minutes * MINUTE;
  return { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), blockedUntil: new Date(end + BREAK_MINUTES * MINUTE).toISOString() };
}

/** Every time that can still be booked, by India date. Days with none are left out. */
export function openSlots(plan: ConsultationPlanId, hours: ConsultationHours, busy: BusyTime[], nowMs: number): SlotDay[] {
  if (hours.paused) return [];
  const taken = busy.map((b) => [Date.parse(b.startsAt), Date.parse(b.blockedUntil)] as const);
  const earliest = nowMs + NOTICE_HOURS * 60 * MINUTE;
  const indiaMidnight = Math.floor((nowMs + INDIA_OFFSET_MS) / DAY) * DAY;
  const result: SlotDay[] = [];
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const day = new Date(indiaMidnight + i * DAY);
    const date = day.toISOString().slice(0, 10);
    if (!hours.days.includes(day.getUTCDay()) || hours.blockedDates.includes(date)) continue;
    const midnight = day.getTime() - INDIA_OFFSET_MS;
    const closes = midnight + hours.endHour * 60 * MINUTE;
    const slots: string[] = [];
    for (let start = midnight + hours.startHour * 60 * MINUTE; start < closes; start += STEP_MINUTES * MINUTE) {
      const times = callTimes(new Date(start).toISOString(), plan);
      if (Date.parse(times.endsAt) > closes) break;
      const until = Date.parse(times.blockedUntil);
      if (start >= earliest && !taken.some(([from, to]) => start < to && until > from)) slots.push(times.startsAt);
    }
    if (slots.length) result.push({ date, slots });
  }
  return result;
}

export function isOpenSlot(startsAt: string, days: SlotDay[]): boolean {
  return days.some((day) => day.slots.includes(startsAt));
}

/** "Thursday, 14 January 2027 at 11:00 am IST" */
export function callTimeLabel(iso: string): string {
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: CONSULTATION_TIMEZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
  return `${date} at ${slotLabel(iso)} IST`;
}

/** "11:00 am", India time. */
export function slotLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: CONSULTATION_TIMEZONE, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
}

/** Only real Google Meet rooms: this link goes out in emails to customers. */
export function isMeetLink(value: string): boolean {
  return /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(value);
}

/** A Google Calendar "new event" page with the call filled in. */
export function calendarUrl(input: { plan: ConsultationPlanId; startsAt: string; endsAt: string; meetLink: string | null }): string {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `EveryMoment: ${CONSULTATION_PLANS[input.plan].name}`,
    dates: `${stamp(input.startsAt)}/${stamp(input.endsAt)}`,
    ...(input.meetLink ? { location: input.meetLink, details: `Join on Google Meet: ${input.meetLink}` } : {}),
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}
