import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { getCashfreeOrder, isCashfreeOrderPaid } from "@/lib/cashfree";
import { MailerError } from "@/features/mailer/repository/types";
import { sendMailerRenewalReminder } from "@/lib/email";
import {
  MAILER_PLANS,
  RENEW_WARNING_DAYS,
  TRIAL_DAYS,
  isMailerPlan,
  entitlementFrom,
  mailerCashfreeOrderId,
  usageMonth,
  type MailerEntitlement,
  type MailerPlan,
} from "@/lib/mailer/plans";

/**
 * Event Mailer plans on the server: which plan an account is on, its limits,
 * the monthly email count, and confirming Cashfree payments. The account is
 * the Mailer tenant (admins.id). The platform owner is never limited.
 *
 * Until the migration 20261223120000_mailer_subscriptions.sql is applied the
 * tables don't exist — then every account is treated as unlimited (logged
 * once per call), so the Mailer keeps working exactly as before.
 */

export interface MailerSubscriptionOrder {
  id: string;
  user_id: string;
  plan: MailerPlan;
  amount_paise: number;
  currency: string;
  environment: "sandbox" | "production";
  status: "pending" | "paid" | "expired";
  customer_phone: string;
  created_at: string;
  paid_at: string | null;
  period_start: string | null;
  period_end: string | null;
}

const UNLIMITED: MailerEntitlement = {
  state: "unlimited",
  plan: null,
  periodEnd: null,
  daysLeft: null,
  limits: null,
  emailsThisMonth: 0,
};

/** Postgres "table doesn't exist" / PostgREST "not in schema cache": billing isn't installed yet. */
function billingMissing(error: { code?: string } | null): boolean {
  return !!error && (error.code === "42P01" || error.code === "PGRST205" || error.code === "42883" || error.code === "PGRST202");
}

/** What the account may do right now. Starts the free trial the first time a Business Owner is seen. */
export async function getMailerEntitlement(userId: string, nowMs: number = Date.now()): Promise<MailerEntitlement> {
  const db = supabaseAdmin();
  const admin = await db.from("admins").select("role").eq("id", userId).maybeSingle<{ role: string }>();
  if (admin.data?.role === "owner") return UNLIMITED;

  const sub = await db.from("mailer_subscriptions").select("plan,is_trial,period_end").eq("user_id", userId).maybeSingle<{ plan: string; is_trial: boolean; period_end: string }>();
  if (billingMissing(sub.error)) {
    console.warn("[mailer] billing tables missing — apply 20261223120000_mailer_subscriptions.sql; treating account as unlimited");
    return UNLIMITED;
  }
  if (sub.error) throw new MailerError("Couldn't load your plan. Please try again.");

  let row = sub.data;
  if (!row) {
    const trialEnd = new Date(nowMs + TRIAL_DAYS * 86_400_000).toISOString();
    const inserted = await db
      .from("mailer_subscriptions")
      .upsert({ user_id: userId, plan: "starter", is_trial: true, period_end: trialEnd }, { onConflict: "user_id", ignoreDuplicates: true })
      .select("plan,is_trial,period_end")
      .maybeSingle<{ plan: string; is_trial: boolean; period_end: string }>();
    row = inserted.data ?? (await db.from("mailer_subscriptions").select("plan,is_trial,period_end").eq("user_id", userId).maybeSingle<{ plan: string; is_trial: boolean; period_end: string }>()).data;
  }

  const usage = await db.from("mailer_usage").select("emails").eq("user_id", userId).eq("month", usageMonth(nowMs)).maybeSingle<{ emails: number }>();
  return entitlementFrom(row, usage.data?.emails ?? 0, nowMs);
}

const RENEW_HINT = "Renew or upgrade from Plan & Billing (/account/profile).";

/** Throws a MailerError when the account can't send `count` more emails this month. */
export async function requireMailerSend(userId: string, count: number): Promise<MailerEntitlement> {
  const ent = await getMailerEntitlement(userId);
  if (ent.state === "unlimited") return ent;
  if (ent.state === "expired") throw new MailerError(`Your Event Mailer plan has ended, so emails can't be sent. ${RENEW_HINT}`);
  const cap = ent.limits!.emailsPerMonth;
  if (ent.emailsThisMonth + count > cap) {
    const left = Math.max(0, cap - ent.emailsThisMonth);
    throw new MailerError(
      `This would go over your plan's ${cap.toLocaleString("en-IN")} emails this month (${left.toLocaleString("en-IN")} left). ${RENEW_HINT}`,
    );
  }
  return ent;
}

/** Adds emails actually sent to this month's count. Never throws — a failed count mustn't fail a send. */
export async function recordMailerEmails(userId: string, sent: number): Promise<void> {
  if (!(sent > 0)) return;
  try {
    const { error } = await supabaseAdmin().rpc("add_mailer_usage", { uid: userId, usage_month: usageMonth(), sent: Math.round(sent) });
    if (error && !billingMissing(error)) console.error("[mailer] couldn't record email usage", { code: error.code });
  } catch {
    console.error("[mailer] couldn't record email usage");
  }
}

/** Throws when adding `adding` contacts would pass the plan's contact limit (or the plan has ended). */
export async function requireContactRoom(userId: string, currentCount: number, adding: number): Promise<void> {
  if (adding <= 0) return;
  const ent = await getMailerEntitlement(userId);
  if (ent.state === "unlimited") return;
  if (ent.state === "expired") throw new MailerError(`Your Event Mailer plan has ended, so new contacts can't be added. ${RENEW_HINT}`);
  const cap = ent.limits!.contacts;
  if (currentCount + adding > cap) {
    throw new MailerError(`Your plan allows ${cap.toLocaleString("en-IN")} contacts (you have ${currentCount.toLocaleString("en-IN")}). ${RENEW_HINT}`);
  }
}

/** Throws when the plan has ended, or connecting one more social account would pass its limit. */
export async function requireSocialRoom(userId: string, connectedCount: number): Promise<void> {
  const ent = await getMailerEntitlement(userId);
  if (ent.state === "unlimited") return;
  if (ent.state === "expired") throw new MailerError(`Your Event Mailer plan has ended. ${RENEW_HINT}`);
  const cap = ent.limits!.socialAccounts;
  if (connectedCount >= cap) {
    throw new MailerError(`Your plan allows ${cap} social media account${cap === 1 ? "" : "s"}. ${RENEW_HINT}`);
  }
}

/** Throws when the plan has ended (for posting to LinkedIn/Instagram). */
export async function requireActivePlan(userId: string): Promise<void> {
  const ent = await getMailerEntitlement(userId);
  if (ent.state === "expired") throw new MailerError(`Your Event Mailer plan has ended. ${RENEW_HINT}`);
}

// --- payments ---------------------------------------------------------------

/**
 * Checks a Mailer order with Cashfree and, once paid, extends the plan
 * (confirm_mailer_order — idempotent). Sandbox payments extend the plan only
 * outside production, so a test key on the live site can't hand out plans.
 */
export async function reconcileMailerOrder(id: string, userId?: string): Promise<"paid" | "pending" | "expired"> {
  let query = supabaseAdmin().from("mailer_subscription_orders").select("*").eq("id", id);
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle<MailerSubscriptionOrder>();
  if (error || !data) throw new Error("Payment not found.");
  if (data.status === "paid") return "paid";
  const config = await cashfreeSettings();
  if (config.environment !== data.environment) throw new Error("This payment belongs to a different payment environment. Contact support.");
  const remoteId = mailerCashfreeOrderId(data.id);
  const order = await getCashfreeOrder(remoteId);
  if (isCashfreeOrderPaid(order, { orderId: remoteId, amount: data.amount_paise / 100, currency: data.currency })) {
    const { error: confirmError } = await supabaseAdmin().rpc("confirm_mailer_order", {
      oid: data.id,
      verified_amount: Math.round(order.order_amount * 100),
      verified_currency: order.order_currency,
      verified_environment: config.environment,
      grant_sandbox: process.env.NODE_ENV !== "production",
    });
    if (confirmError) throw new Error("Payment received; confirmation is still processing. Please check again.");
    return "paid";
  }
  if (order.order_status === "PAID") throw new Error("Payment details do not match this order. Contact support.");
  if (["EXPIRED", "TERMINATED"].includes(order.order_status)) {
    await supabaseAdmin().from("mailer_subscription_orders").update({ status: "expired" }).eq("id", id).eq("status", "pending");
    return "expired";
  }
  return "pending";
}

export function planPricePaise(plan: MailerPlan): number {
  return MAILER_PLANS[plan].amountPaise;
}

// --- renewal reminders --------------------------------------------------------

/**
 * Daily job: emails every account whose trial or plan ends within
 * RENEW_WARNING_DAYS, once per period (reminder_sent_for = that period_end).
 * Returns how many reminders went out. No-op until billing is installed.
 */
export async function sendRenewalReminders(origin: string, nowMs: number = Date.now()): Promise<number> {
  const db = supabaseAdmin();
  const soon = new Date(nowMs + RENEW_WARNING_DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from("mailer_subscriptions")
    .select("user_id,plan,is_trial,period_end,reminder_sent_for")
    .gt("period_end", new Date(nowMs).toISOString())
    .lte("period_end", soon)
    .limit(500);
  if (billingMissing(error)) return 0;
  if (error) throw new Error("Couldn't load plans ending soon.");
  let sent = 0;
  for (const row of data ?? []) {
    if (row.reminder_sent_for && new Date(row.reminder_sent_for).getTime() === new Date(row.period_end).getTime()) continue;
    const admin = await db.from("admins").select("email,name,role").eq("id", row.user_id).maybeSingle<{ email: string; name: string | null; role: string }>();
    if (!admin.data?.email || admin.data.role === "owner") continue;
    await sendMailerRenewalReminder({
      to: admin.data.email,
      name: admin.data.name || admin.data.email,
      planName: isMailerPlan(row.plan) ? MAILER_PLANS[row.plan].name : "Event Mailer",
      trial: row.is_trial,
      endsOn: new Date(row.period_end).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }),
      renewUrl: `${origin}/account/profile${row.is_trial ? "#plans-heading" : `?plan=${row.plan}#checkout`}`,
    });
    // Only this period: a renewal sets a new period_end (and clears the mark), so the next one is reminded too.
    await db.from("mailer_subscriptions").update({ reminder_sent_for: row.period_end }).eq("user_id", row.user_id).eq("period_end", row.period_end);
    sent += 1;
  }
  return sent;
}
