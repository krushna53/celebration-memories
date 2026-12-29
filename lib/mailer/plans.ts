import type { EmailProviderId } from "@/types/mailer-email-config";
import { AUTOMATION_TIMEZONE } from "@/lib/mailer/automations";
import type { SendingTotals } from "@/lib/mailer/sending-health";

/**
 * Event Mailer plans. Pure (no server imports), so the Plan page, the owner's
 * page and the server all read the same numbers. A plan is assigned by the
 * platform owner at /admin/mailer-plans, or paid for a month at a time
 * (services/mailer/plan-orders.ts).
 *
 * Free, Team and Business send through EveryMoment's shared Resend account;
 * Premium companies add their own Resend account (and pay Resend for it).
 */

export type MailerPlanId = "free" | "team" | "business" | "premium";

export interface MailerPlan {
  id: MailerPlanId;
  label: string;
  /** Rupees per month. */
  priceInr: number;
  maxContacts: number;
  emailsPerMonth: number;
  /** AI requests a month: emails, posts and greetings written with AI, and new AI holiday searches. */
  aiPerMonth: number;
  /** "shared" = EveryMoment's Resend account; "own" = the company's own Resend account. */
  resend: "shared" | "own";
  /** False: customers can't see or buy it; the owner can still assign it by hand. */
  onSale: boolean;
}

export const MAILER_PLANS: readonly MailerPlan[] = [
  { id: "free", label: "Free", priceInr: 0, maxContacts: 50, emailsPerMonth: 50, aiPerMonth: 5, resend: "shared", onSale: true },
  { id: "team", label: "Team", priceInr: 399, maxContacts: 250, emailsPerMonth: 1_000, aiPerMonth: 50, resend: "shared", onSale: true },
  { id: "business", label: "Business", priceInr: 699, maxContacts: 500, emailsPerMonth: 3_000, aiPerMonth: 150, resend: "shared", onSale: true },
  // Sold with the company's own Resend account; see SHARED_EMAILS_MAX for its shared sending.
  // Off sale until campaigns can pass 300 people and a company's data can pass 900 KB (docs/mailer-plans.md).
  { id: "premium", label: "Premium", priceInr: 999, maxContacts: 2_000, emailsPerMonth: 50_000, aiPerMonth: 150, resend: "own", onSale: false },
];

/**
 * The most any company may send through EveryMoment's shared account in a
 * month. Keeps a Premium company working while it sets up its own Resend
 * account, without its 50,000 emails landing on our bill.
 */
export const SHARED_EMAILS_MAX = 3_000;

export function emailAllowance(plan: MailerPlan, provider: EmailProviderId): number {
  return provider === "shared" ? Math.min(plan.emailsPerMonth, SHARED_EMAILS_MAX) : plan.emailsPerMonth;
}

export const OWN_RESEND_MESSAGE = "Sending through your own Resend account isn't part of your plan. Switch to EveryMoment sending in Email Settings, or contact us.";

export function isMailerPlanId(value: unknown): value is MailerPlanId {
  return MAILER_PLANS.some((p) => p.id === value);
}

/** Anything unknown (or no plan assigned yet) is Free. */
export function mailerPlan(id: unknown): MailerPlan {
  return MAILER_PLANS.find((p) => p.id === id) ?? MAILER_PLANS[0]!;
}

/**
 * A plan button's words. `current` is the signed-in company's plan, or null
 * for a visitor (or when it isn't known).
 */
export function planButtonLabel(planId: MailerPlanId, current: MailerPlanId | null): string {
  const plan = mailerPlan(planId);
  if (plan.priceInr === 0) return "Start free";
  if (!current) return `Choose ${plan.label}`;
  if (current === plan.id) return "Add a month";
  return `${plan.priceInr > mailerPlan(current).priceInr ? "Upgrade" : "Switch"} to ${plan.label}`;
}

/** mailerTenants/{tenantId}/billing/plan */
export interface PlanRecord {
  plan: MailerPlanId;
  /** Paid until then. Missing when the owner set the plan by hand: that has no end date. */
  paidUntil?: string | null;
  setBy?: string;
  setAt?: string;
  /** The paidUntil the company was already reminded about. */
  remindedFor?: string;
}

/** A plan keeps working this long after its last paid day. */
export const GRACE_DAYS = 3;
const DAY_MS = 86_400_000;

/** The plan in force: a paid one falls back to Free after its last day and the grace days. */
export function currentPlan(record: Partial<PlanRecord> | null | undefined, nowMs: number): MailerPlan {
  if (record?.paidUntil && Date.parse(record.paidUntil) + GRACE_DAYS * DAY_MS < nowMs) return MAILER_PLANS[0]!;
  return mailerPlan(record?.plan);
}

/** Same day next month, or that month's last day. */
function addMonth(ms: number): number {
  const d = new Date(ms);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + 1);
  if (d.getUTCDate() !== day) d.setUTCDate(0);
  return d.getTime();
}

/**
 * How far one more month of `plan` reaches. The same plan is extended from
 * its end; another plan starts now, and the days left on the old one are
 * converted by price (10 days of ₹699 are 17.5 days of ₹399).
 */
export function paidUntilAfter(record: Partial<PlanRecord> | null | undefined, plan: MailerPlanId, nowMs: number): string {
  const end = record?.paidUntil ? Date.parse(record.paidUntil) : 0;
  if (end <= nowMs) return new Date(addMonth(nowMs)).toISOString();
  if (record?.plan === plan) return new Date(addMonth(end)).toISOString();
  const credit = (end - nowMs) * (mailerPlan(record?.plan).priceInr / mailerPlan(plan).priceInr);
  return new Date(Math.round(addMonth(nowMs) + credit)).toISOString();
}

/** "5 January 2027", India time. */
export function planEndsLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: AUTOMATION_TIMEZONE, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}

export interface PlanPayment {
  id: string;
  plan: MailerPlanId;
  amountInr: number;
  /** "review": paid, but the owner has to decide what it's for. */
  status: "paid" | "review";
  paidAt: string;
  paidUntil: string | null;
}

/** What the Plan page shows. */
export interface MailerPlanUsage {
  plan: MailerPlanId;
  contacts: number;
  /** Emails counted this month (sent, or being sent right now). */
  emails: number;
  /** AI requests counted this month. */
  ai: number;
  /** "2026-12", India time. */
  month: string;
  /** False while MAILER_PLAN_LIMITS is off: only shared sending is limited then. */
  limitsOn: boolean;
  /** The last paid day; null on Free or when the owner set the plan. */
  paidUntil: string | null;
  /** Plans can be paid for online here. */
  checkout: boolean;
  payments: PlanPayment[];
  /** EveryMoment sending over the last 30 days; `paused` says why nothing goes out. */
  shared: SendingTotals & { paused: string | null };
}

/** The month emails are counted in ("2026-12"), India time. */
export function usageMonth(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: AUTOMATION_TIMEZONE, year: "numeric", month: "2-digit" }).format(new Date(nowMs)).slice(0, 7);
}

const n = (value: number) => value.toLocaleString("en-IN");

/** Don't suggest an upgrade when there's nothing bigger to buy. */
const moreRoom = (plan: MailerPlan) => (MAILER_PLANS.some((p) => p.onSale && p.priceInr > plan.priceInr) ? "upgrade your plan" : "contact us");

export function emailLimitMessage(plan: MailerPlan, provider: EmailProviderId, used: number, wanted: number): string {
  const allowance = emailAllowance(plan, provider);
  const left = Math.max(0, allowance - used);
  if (allowance < plan.emailsPerMonth) {
    return `EveryMoment sending covers ${n(allowance)} emails a month and has ${n(left)} left — this needs ${n(wanted)}. Add your own Resend account in Email Settings to use your ${plan.label} plan's ${n(plan.emailsPerMonth)}.`;
  }
  return `Your ${plan.label} plan includes ${n(plan.emailsPerMonth)} emails a month and has ${n(left)} left — this needs ${n(wanted)}. Send to fewer people, wait for next month or ${moreRoom(plan)}.`;
}

export function aiLimitMessage(plan: MailerPlan): string {
  return `You've used all ${n(plan.aiPerMonth)} AI requests in your ${plan.label} plan this month. You can still write it yourself, wait for next month or ${moreRoom(plan)}.`;
}

export function contactLimitMessage(plan: MailerPlan, before: number, after: number): string {
  return `Your ${plan.label} plan allows ${n(plan.maxContacts)} contacts. You have ${n(before)} and this would make ${n(after)}. Remove some contacts or ${moreRoom(plan)}.`;
}
