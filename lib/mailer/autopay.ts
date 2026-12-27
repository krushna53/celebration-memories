import { mailerPlan, paidUntilAfter, type MailerPlanId, type PlanRecord } from "@/lib/mailer/plans";

/**
 * Automatic monthly payments for Event Mailer plans. Pure (no server
 * imports), so the checkout window shows exactly what the server asks
 * Cashfree for (services/mailer/plan-autopay.ts).
 */

const DAY_MS = 86_400_000;
const IST_MS = 5.5 * 3_600_000;

/** Server only. Off until MAILER_AUTOPAY=on: Cashfree has to enable Subscriptions for the merchant account first. Existing ones keep working when it's off. */
export function autopaySwitchedOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.MAILER_AUTOPAY ?? "").trim().toLowerCase() === "on";
}

/** With fewer paid days left than this, a month is paid straight away: a first charge needs a few days' notice. */
const MIN_DAYS_LEFT = 7;
/** Cashfree can't set up a mandate for ₹0, so an already paid company is charged this and gets it back. */
export const CHECK_AMOUNT_INR = 1;

/** mailerTenants/{tenantId}/billing/autopay — the company's automatic payment, while it's on. */
export interface PlanAutopay {
  plan: MailerPlanId;
  /** Taken every month. */
  amountInr: number;
  /** "paused": paused in the customer's UPI app, or on hold at the bank. */
  state: "on" | "paused";
  nextChargeAt: string | null;
}

export interface AutopayTerms {
  payNowInr: number;
  /** False: `payNowInr` is only the refunded check, because the coming days are already paid for. */
  paysMonth: boolean;
  /** The first automatic charge. */
  firstChargeAt: string;
}

/**
 * The day before the paid days end, 10:00 India time. Never after the 28th, so
 * monthly charges fall on the same day in every month, February included.
 */
function chargeDay(endMs: number): string {
  const d = new Date(endMs - DAY_MS + IST_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), Math.min(d.getUTCDate(), 28), 10) - IST_MS).toISOString();
}

/** What turning on automatic payments for `plan` costs now, and when the monthly charges start. */
export function autopayTerms(record: Partial<PlanRecord> | null | undefined, plan: MailerPlanId, nowMs: number): AutopayTerms {
  const end = record?.paidUntil ? Date.parse(record.paidUntil) : 0;
  if (record?.plan === plan && end - nowMs >= MIN_DAYS_LEFT * DAY_MS) return { payNowInr: CHECK_AMOUNT_INR, paysMonth: false, firstChargeAt: chargeDay(end) };
  return { payNowInr: mailerPlan(plan).priceInr, paysMonth: true, firstChargeAt: chargeDay(Date.parse(paidUntilAfter(record, plan, nowMs))) };
}

/** One line in the payment history. */
export interface PlanTransaction {
  id: string;
  plan: MailerPlanId;
  kind: "once" | "auto";
  amountInr: number;
  /**
   * "review": paid, but the owner has to decide what it's for. "check": the
   * ₹1 that Cashfree refunds. "unfinished": the payment page was left unpaid.
   */
  status: "paid" | "review" | "check" | "failed" | "pending" | "unfinished";
  at: string;
  /** The last day it paid for. */
  paidUntil: string | null;
  /** Why it failed, in the bank's words. */
  reason: string | null;
  /** Cashfree's id, for questions about the payment. */
  reference: string;
}

export const TRANSACTION_STATUS: Record<PlanTransaction["status"], string> = {
  paid: "Paid",
  review: "Being checked",
  check: "Set-up check, refunded",
  failed: "Failed",
  pending: "Waiting for payment",
  unfinished: "Not completed",
};

const cell = (value: string | number) => {
  const text = String(value);
  // A bank's message must not run as a formula when the file is opened in Excel.
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

export function transactionsCsv(rows: readonly PlanTransaction[]): string {
  const day = (iso: string) => new Date(Date.parse(iso) + IST_MS).toISOString().slice(0, 10);
  return [
    ["Date", "Plan", "Type", "Amount (INR)", "Status", "Paid until", "Reason", "Reference"],
    ...rows.map((t) => [day(t.at), mailerPlan(t.plan).label, t.kind === "auto" ? "Automatic" : "One-time", t.amountInr, TRANSACTION_STATUS[t.status], t.paidUntil ? day(t.paidUntil) : "", t.reason ?? "", t.reference]),
  ].map((row) => row.map(cell).join(",")).join("\r\n");
}
