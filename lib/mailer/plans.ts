import type { EmailProviderId } from "@/types/mailer-email-config";
import { AUTOMATION_TIMEZONE } from "@/lib/mailer/automations";
import type { SendingTotals } from "@/lib/mailer/sending-health";

/**
 * Event Mailer plans. Pure (no server imports), so the Plan page, the owner's
 * page and the server all read the same numbers. A plan is assigned by the
 * platform owner at /admin/mailer-plans — there is no checkout yet.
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
  /** "shared" = EveryMoment's Resend account; "own" = the company's own Resend account. */
  resend: "shared" | "own";
}

export const MAILER_PLANS: readonly MailerPlan[] = [
  { id: "free", label: "Free", priceInr: 0, maxContacts: 50, emailsPerMonth: 50, resend: "shared" },
  { id: "team", label: "Team", priceInr: 399, maxContacts: 250, emailsPerMonth: 1_000, resend: "shared" },
  { id: "business", label: "Business", priceInr: 699, maxContacts: 500, emailsPerMonth: 3_000, resend: "shared" },
  // Sold with the company's own Resend account; see SHARED_EMAILS_MAX for its shared sending.
  { id: "premium", label: "Premium", priceInr: 999, maxContacts: 2_000, emailsPerMonth: 50_000, resend: "own" },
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

export const OWN_RESEND_MESSAGE = "Sending through your own Resend account is part of the Premium plan. Switch to EveryMoment sending in Email Settings, or upgrade.";

export function isMailerPlanId(value: unknown): value is MailerPlanId {
  return MAILER_PLANS.some((p) => p.id === value);
}

/** Anything unknown (or no plan assigned yet) is Free. */
export function mailerPlan(id: unknown): MailerPlan {
  return MAILER_PLANS.find((p) => p.id === id) ?? MAILER_PLANS[0]!;
}

/** What the Plan page shows. */
export interface MailerPlanUsage {
  plan: MailerPlanId;
  contacts: number;
  /** Emails counted this month (sent, or being sent right now). */
  emails: number;
  /** "2026-12", India time. */
  month: string;
  /** False while MAILER_PLAN_LIMITS is off: only shared sending is limited then. */
  limitsOn: boolean;
  /** EveryMoment sending over the last 30 days; `paused` says why nothing goes out. */
  shared: SendingTotals & { paused: string | null };
}

/** The month emails are counted in ("2026-12"), India time. */
export function usageMonth(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: AUTOMATION_TIMEZONE, year: "numeric", month: "2-digit" }).format(new Date(nowMs)).slice(0, 7);
}

const n = (value: number) => value.toLocaleString("en-IN");

export function emailLimitMessage(plan: MailerPlan, provider: EmailProviderId, used: number, wanted: number): string {
  const allowance = emailAllowance(plan, provider);
  const left = Math.max(0, allowance - used);
  if (allowance < plan.emailsPerMonth) {
    return `EveryMoment sending covers ${n(allowance)} emails a month and has ${n(left)} left — this needs ${n(wanted)}. Add your own Resend account in Email Settings to use your ${plan.label} plan's ${n(plan.emailsPerMonth)}.`;
  }
  return `Your ${plan.label} plan includes ${n(plan.emailsPerMonth)} emails a month and has ${n(left)} left — this needs ${n(wanted)}. Send to fewer people, wait for next month or upgrade your plan.`;
}

export function contactLimitMessage(plan: MailerPlan, before: number, after: number): string {
  return `Your ${plan.label} plan allows ${n(plan.maxContacts)} contacts. You have ${n(before)} and this would make ${n(after)}. Remove some contacts or upgrade your plan.`;
}
