/**
 * Event Mailer subscription plans — the one place their prices and limits
 * live. The landing page (app/email-campaigns), the profile/checkout page
 * (app/account/profile) and the limit checks (services/mailer/subscription.ts)
 * all read from here.
 *
 * Renewal is manual: each payment buys PERIOD_DAYS more days of the chosen
 * plan (added after any days still left). A new Business Owner account gets
 * TRIAL_DAYS free on the Starter limits. The platform owner is never limited.
 */

export const MAILER_PLANS = {
  starter: {
    name: "Starter",
    amountPaise: 99_900,
    emailsPerMonth: 5_000,
    contacts: 1_000,
    socialAccounts: 1,
    features: ["5,000 emails/month", "1,000 contacts", "1 social media account", "Email templates", "Basic reports"],
  },
  growth: {
    name: "Growth",
    amountPaise: 249_900,
    emailsPerMonth: 25_000,
    contacts: 5_000,
    socialAccounts: 3,
    features: ["25,000 emails/month", "5,000 contacts", "Up to 3 social media accounts", "Birthday & anniversary automations", "Analytics & reports"],
  },
  business: {
    name: "Business",
    amountPaise: 499_900,
    emailsPerMonth: 100_000,
    contacts: 20_000,
    socialAccounts: 5,
    features: ["100,000 emails/month", "20,000 contacts", "Up to 5 social media accounts", "Everything in Growth", "Priority support"],
  },
} as const;

export type MailerPlan = keyof typeof MAILER_PLANS;
export const MAILER_PLAN_IDS = Object.keys(MAILER_PLANS) as MailerPlan[];
/** The plan the landing page marks "Most Popular". */
export const POPULAR_MAILER_PLAN: MailerPlan = "growth";

export const TRIAL_DAYS = 14;
export const PERIOD_DAYS = 30;
/** Days before the end when the Mailer starts showing "renew" and the reminder email goes out. */
export const RENEW_WARNING_DAYS = 3;

export function isMailerPlan(value: unknown): value is MailerPlan {
  return typeof value === "string" && Object.hasOwn(MAILER_PLANS, value);
}

export function formatRupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN")}`;
}

/** Cashfree order ids for Mailer payments: "ems_" + the order uuid without dashes (45 chars max). */
export const MAILER_ORDER_PREFIX = "ems_";
export function mailerCashfreeOrderId(id: string): string {
  return `${MAILER_ORDER_PREFIX}${id.replaceAll("-", "")}`;
}
export function localMailerOrderId(value: string): string | null {
  if (!/^ems_[a-f0-9]{32}$/.test(value)) return null;
  const h = value.slice(MAILER_ORDER_PREFIX.length);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Calendar month "YYYY-MM" in India time — the window the monthly email limit counts in. */
export function usageMonth(nowMs: number = Date.now()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(new Date(nowMs));
  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${y}-${m}`;
}

export type MailerAccessState = "unlimited" | "trial" | "active" | "expired";

/** What the account can do right now — computed on the server from the subscription row. */
export interface MailerEntitlement {
  state: MailerAccessState;
  plan: MailerPlan | null;
  /** ISO time the trial/paid period ends; null for "unlimited". */
  periodEnd: string | null;
  daysLeft: number | null;
  limits: { emailsPerMonth: number; contacts: number; socialAccounts: number } | null;
  emailsThisMonth: number;
}

export function daysUntil(iso: string, nowMs: number = Date.now()): number {
  return Math.ceil((new Date(iso).getTime() - nowMs) / 86_400_000);
}

/** Pure: the entitlement for a subscription row (null = none yet). */
export function entitlementFrom(
  row: { plan: string; is_trial: boolean; period_end: string } | null,
  emailsThisMonth: number,
  nowMs: number = Date.now(),
): MailerEntitlement {
  if (!row || !isMailerPlan(row.plan)) {
    return { state: "expired", plan: null, periodEnd: null, daysLeft: null, limits: null, emailsThisMonth };
  }
  const p = MAILER_PLANS[row.plan];
  const left = daysUntil(row.period_end, nowMs);
  const live = new Date(row.period_end).getTime() > nowMs;
  return {
    state: !live ? "expired" : row.is_trial ? "trial" : "active",
    plan: row.plan,
    periodEnd: row.period_end,
    daysLeft: Math.max(0, left),
    limits: { emailsPerMonth: p.emailsPerMonth, contacts: p.contacts, socialAccounts: p.socialAccounts },
    emailsThisMonth,
  };
}
