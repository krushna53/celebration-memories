/**
 * When a company's shared sending is paused. Pure. Every company on
 * EveryMoment sending shares one Resend account, and Resend may stop the whole
 * account above 4% bounces or 0.08% spam complaints — so one bad list has to
 * be stopped before it stops everybody.
 */

export const HEALTH_DAYS = 30;
export const MAX_BOUNCE_RATE = 0.04;
export const MAX_COMPLAINT_RATE = 0.0008;
/** Below these a rate says little: 1 bounce out of 10 emails is 10%. */
export const MIN_BOUNCES = 5;
export const MIN_COMPLAINTS = 2;

/** One day (India time) of a company's shared sending. Bounces and complaints are Resend email ids, so a repeated report counts once. */
export interface SendingDay {
  sent: number;
  bounced: string[];
  complained: string[];
}

export type PauseReason = "bounces" | "complaints" | "manual";

export interface SendingPause {
  reason: PauseReason;
  at: string;
  /** What triggered it (0 when paused by hand). */
  count: number;
  sent: number;
}

/** mailerTenants/{tenantId}/billing/sharedSending */
export interface SendingHealth {
  days: Record<string, SendingDay>;
  paused: SendingPause | null;
}

export interface SendingTotals {
  sent: number;
  bounced: number;
  complained: number;
}

export function healthOf(value: unknown): SendingHealth {
  const v = (value ?? {}) as Partial<SendingHealth>;
  return { days: v.days ?? {}, paused: v.paused ?? null };
}

/** Drops days outside the window that ends on `today` (YYYY-MM-DD). */
export function recentDays(days: SendingHealth["days"], today: string): SendingHealth["days"] {
  const first = new Date(Date.parse(`${today}T00:00:00Z`) - (HEALTH_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  return Object.fromEntries(Object.entries(days).filter(([day]) => day >= first));
}

export function totalsOf(days: SendingHealth["days"]): SendingTotals {
  const total = { sent: 0, bounced: 0, complained: 0 };
  for (const d of Object.values(days)) {
    total.sent += d.sent;
    total.bounced += d.bounced.length;
    total.complained += d.complained.length;
  }
  return total;
}

export function addToDay(days: SendingHealth["days"], day: string, change: { sent?: number; bounced?: string; complained?: string }): void {
  const d = days[day] ?? { sent: 0, bounced: [], complained: [] };
  days[day] = {
    sent: Math.max(0, d.sent + (change.sent ?? 0)),
    bounced: change.bounced ? [...d.bounced, change.bounced] : d.bounced,
    complained: change.complained ? [...d.complained, change.complained] : d.complained,
  };
}

/** The reason to pause, or null while the numbers are fine. */
export function pauseNeeded(t: SendingTotals, at: string): SendingPause | null {
  const sent = Math.max(1, t.sent);
  if (t.complained >= MIN_COMPLAINTS && t.complained / sent >= MAX_COMPLAINT_RATE) return { reason: "complaints", at, count: t.complained, sent: t.sent };
  if (t.bounced >= MIN_BOUNCES && t.bounced / sent >= MAX_BOUNCE_RATE) return { reason: "bounces", at, count: t.bounced, sent: t.sent };
  return null;
}

/** For the company: why nothing goes out, and what to do. */
export function pauseMessage(p: SendingPause): string {
  const n = (v: number) => v.toLocaleString("en-IN");
  if (p.reason === "bounces") {
    return `EveryMoment sending is paused for your company: ${n(p.count)} of ${n(p.sent)} recent emails bounced. Remove old or mistyped addresses from your contacts, then contact us to switch it back on.`;
  }
  if (p.reason === "complaints") {
    return `EveryMoment sending is paused for your company: ${n(p.count)} people marked your emails as spam. Email only people who expect to hear from you, then contact us to switch it back on.`;
  }
  return "EveryMoment sending is paused for your company. Contact us to switch it back on.";
}

export type BlockReason = "bounced" | "complaint";

export const BLOCKED_MESSAGE: Record<BlockReason, string> = {
  bounced: "Not sent: earlier emails to this address bounced, so it's blocked. Check the address with the person.",
  complaint: "Not sent: this person marked an earlier email as spam, so the address is blocked.",
};
