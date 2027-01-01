import "server-only";
import { randomUUID } from "node:crypto";

import { createCashfreeOrder, getCashfreeOrder, isCashfreeOrderPaid, terminateCashfreeOrder, type CashfreeOrder } from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { sendMailerPlanNotification } from "@/lib/email";
import { currentPlan, isMailerPlanId, mailerPlan, paidUntilAfter, planEndsLabel, type MailerPlanId, type PlanPayment, type PlanRecord } from "@/lib/mailer/plans";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MailerError } from "@/features/mailer/repository/types";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import { planRef } from "@/services/mailer/plan-usage";
import { withPaymentAlert } from "@/services/payment-alerts";

/**
 * Paying for a Mailer plan with Cashfree: one month at a time, no automatic
 * renewal.
 *   mailerPlanOrders/{orderId}                    the payment (kept for the accounts, see forgetPayer)
 *   mailerTenants/{tenantId}/billing/checkout     { orderId } — the company's latest checkout
 *
 * A plan is only given after asking Cashfree itself about the order; the
 * browser coming back and the webhook are just reasons to ask.
 */

export const MAILER_ORDER_PREFIX = "mailer_";
const ORDER_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const CHECKOUT_MINUTES = 30;
const REMIND_DAYS = 3;
const DAY_MS = 86_400_000;

type OrderStatus = "pending" | "paid" | "review" | "expired";

interface PlanOrder {
  tenantId: string;
  plan: MailerPlanId;
  amountPaise: number;
  currency: "INR";
  environment: "sandbox" | "production";
  status: OrderStatus;
  phone: string | null;
  createdAt: string;
  /** Left out until it's paid, so listing by paidAt finds only payments. */
  paidAt?: string;
  paidUntil?: string;
  /** The company deleted its account. */
  closed?: boolean;
}

const orders = () => mailerFirestore().collection("mailerPlanOrders");
const checkoutRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("billing").doc("checkout");
const remoteId = (id: string) => MAILER_ORDER_PREFIX + id;

/** Test payments only count while developing: on the real site they'd hand out plans for free. */
async function checkoutEnvironment(): Promise<PlanOrder["environment"] | null> {
  const { appId, secretKey, environment } = await cashfreeSettings();
  if (!appId || !secretKey) return null;
  return environment === "production" || process.env.NODE_ENV !== "production" ? environment : null;
}

export async function planCheckoutReady(): Promise<boolean> {
  return (await checkoutEnvironment().catch(() => null)) !== null;
}

const isMissing = (err: unknown) => err instanceof Error && err.message.includes("(404)");

/**
 * Asks Cashfree about the order and gives the plan if it's paid. Safe to
 * repeat. `tenantId` limits it to that company's orders (null when there's
 * no such order).
 */
export async function reconcileMailerOrder(id: string, tenantId?: string): Promise<OrderStatus | null> {
  if (!ORDER_ID.test(id)) return null;
  const ref = orders().doc(id);
  const order = (await ref.get()).data() as PlanOrder | undefined;
  if (!order || (tenantId && order.tenantId !== tenantId)) return null;
  if (order.status === "paid" || order.status === "review") return order.status;
  if ((await checkoutEnvironment()) !== order.environment) throw new Error("This payment belongs to a different Cashfree environment.");

  let remote: CashfreeOrder;
  try {
    remote = await getCashfreeOrder(remoteId(id));
  } catch (err) {
    // Never reached Cashfree (we stopped in between), so nobody can have paid it.
    if (!isMissing(err) || Date.now() - Date.parse(order.createdAt) < 2 * 60_000) throw err;
    return expire(id);
  }
  if (isCashfreeOrderPaid(remote, { orderId: remoteId(id), amount: order.amountPaise / 100, currency: order.currency })) {
    return withPaymentAlert({
      reference: `mailer:${id}`,
      item: `Event Mailer ${mailerPlan(order.plan).label} plan, one month`,
      amountMinor: order.amountPaise,
      currency: order.currency,
      payer: { email: await accountEmail(order.tenantId).catch(() => null), phone: order.phone },
      details: order.environment === "sandbox" ? ["Test payment"] : [],
      adminPath: "/admin/mailer-plans",
    }, () => confirm(id));
  }
  if (remote.order_status === "PAID") throw new Error("The verified payment doesn't match the order.");
  return ["EXPIRED", "TERMINATED"].includes(remote.order_status) ? expire(id) : order.status;
}

async function expire(id: string): Promise<OrderStatus> {
  const ref = orders().doc(id);
  return mailerFirestore().runTransaction(async (tx) => {
    const status = (await tx.get(ref)).get("status") as OrderStatus;
    if (status !== "pending") return status;
    tx.update(ref, { status: "expired" });
    return "expired";
  });
}

/** Gives the plan for a verified payment, once. */
async function confirm(id: string): Promise<OrderStatus> {
  const ref = orders().doc(id);
  const done = await mailerFirestore().runTransaction(async (tx) => {
    const order = (await tx.get(ref)).data() as PlanOrder;
    if (order.status === "paid" || order.status === "review") return { order, isNew: false };
    const record = (await tx.get(planRef(order.tenantId))).data() as PlanRecord | undefined;
    const now = Date.now();
    const paidAt = new Date(now).toISOString();
    // A plan set by hand has no end date, and a deleted company has no plan: the owner decides what this payment is for.
    const byHand = currentPlan(record, now).id !== "free" && !record?.paidUntil;
    if (order.closed || byHand) {
      tx.update(ref, { status: "review", paidAt });
      return { order: { ...order, status: "review" as const }, isNew: true };
    }
    const paidUntil = paidUntilAfter(record, order.plan, now);
    tx.set(planRef(order.tenantId), { plan: order.plan, paidUntil, setBy: `payment:${id}`, setAt: paidAt } satisfies PlanRecord);
    tx.update(ref, { status: "paid", paidAt, paidUntil });
    return { order: { ...order, status: "paid" as const, paidUntil }, isNew: true };
  });
  if (done.isNew) await tellAboutPayment(done.order);
  return done.order.status;
}

/** Opens Cashfree's payment page for one month of `plan`, picking up an unfinished checkout for the same plan. */
export async function startPlanCheckout(tenantId: string, plan: unknown, phone: unknown, email: string | null): Promise<{ sessionId: string; environment: PlanOrder["environment"] }> {
  if (!isMailerPlanId(plan) || plan === "free") throw new MailerError("Pick a plan.");
  const chosen = mailerPlan(plan);
  if (!chosen.onSale) throw new MailerError(`The ${chosen.label} plan isn't on sale yet. Please pick another plan.`);
  const cleanPhone = typeof phone === "string" ? phone.replace(/[\s()-]/g, "") : "";
  if (!/^\+?\d{10,15}$/.test(cleanPhone)) throw new MailerError("Enter a mobile number, with its country code if it isn't Indian.");
  const environment = await checkoutEnvironment();
  if (!environment) throw new MailerError("Online payment isn't available yet. Please contact us to change your plan.");

  const previousId = (await checkoutRef(tenantId).get()).get("orderId") as string | undefined;
  const previous = previousId ? ((await orders().doc(previousId).get()).data() as PlanOrder | undefined) : undefined;
  if (previousId && previous?.status === "pending") {
    const remote = await getCashfreeOrder(remoteId(previousId)).catch(() => null);
    const same = previous.plan === plan && previous.amountPaise === chosen.priceInr * 100 && previous.environment === environment;
    if (same && remote?.order_status === "ACTIVE" && remote.payment_session_id) return { sessionId: remote.payment_session_id, environment };
    // Another plan: close the old one first, so both can't be paid.
    if (remote?.order_status === "ACTIVE") await terminateCashfreeOrder(remoteId(previousId)).catch(() => null);
    const status = await reconcileMailerOrder(previousId).catch(() => "pending" as const);
    if (status === "paid" || status === "review") throw new MailerError("Your earlier payment has just gone through. Refresh this page to see your plan.");
    if (status === "pending") throw new MailerError("Your earlier payment is still being checked. Please try again in a few minutes.");
  }

  const id = randomUUID();
  const now = Date.now();
  await mailerFirestore().runTransaction(async (tx) => {
    const [latest, planSnap] = await tx.getAll(checkoutRef(tenantId), planRef(tenantId));
    if ((latest!.get("orderId") as string | undefined) !== previousId) throw new MailerError("A payment was just started in another tab. Finish it there, or refresh this page.");
    const record = planSnap!.data() as PlanRecord | undefined;
    if (currentPlan(record, now).id !== "free" && !record?.paidUntil) throw new MailerError("EveryMoment set your plan, so please contact us to change it.");
    tx.set(orders().doc(id), {
      tenantId, plan, amountPaise: chosen.priceInr * 100, currency: "INR", environment, status: "pending", phone: cleanPhone, createdAt: new Date(now).toISOString(),
    } satisfies PlanOrder);
    tx.set(checkoutRef(tenantId), { orderId: id });
  });

  try {
    const remote = await createCashfreeOrder({
      orderId: remoteId(id),
      idempotencyKey: id,
      amount: chosen.priceInr,
      currency: "INR",
      customerId: tenantId,
      customerPhone: cleanPhone,
      customerEmail: email ?? undefined,
      returnUrl: `${SITE_URL.replace(/\/$/, "")}/admin/mailer?view=plan&order=${id}`,
      notifyUrl: `${SITE_URL.replace(/\/$/, "")}/api/webhooks/cashfree`,
      expiresAt: new Date(now + CHECKOUT_MINUTES * 60_000).toISOString(),
    });
    if (remote.order_status !== "ACTIVE") throw new Error("Cashfree didn't open the order.");
    return { sessionId: remote.payment_session_id, environment };
  } catch (err) {
    // The payment page was never shown, so this order can't be paid.
    console.error("[mailer] couldn't open a plan checkout", { name: (err as Error)?.name });
    await expire(id).catch(() => null);
    throw new MailerError("Couldn't open the payment page. Please try again.");
  }
}

/** After coming back from Cashfree. */
export async function checkPlanPayment(tenantId: string, orderId: unknown): Promise<OrderStatus> {
  let status: OrderStatus | null;
  try {
    status = typeof orderId === "string" ? await reconcileMailerOrder(orderId, tenantId) : null;
  } catch (err) {
    console.error("[mailer] couldn't check a plan payment", { name: (err as Error)?.name });
    throw new MailerError("Couldn't check your payment just now. If you paid, your plan updates by itself.");
  }
  if (!status) throw new MailerError("We couldn't find that payment.");
  return status;
}

const toPayment = (id: string, o: PlanOrder): PlanPayment => ({ id, plan: o.plan, amountInr: o.amountPaise / 100, status: o.status === "review" ? "review" : "paid", paidAt: o.paidAt!, paidUntil: o.paidUntil ?? null });

/** A company's payments, newest first. */
export async function planPayments(tenantId: string): Promise<PlanPayment[]> {
  const snap = await orders().where("tenantId", "==", tenantId).get();
  return snap.docs
    .map((d) => ({ id: d.id, order: d.data() as PlanOrder }))
    .filter(({ order }) => order.paidAt)
    .map(({ id, order }) => toPayment(id, order))
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt));
}

/** Everyone's latest payments, for the owner. */
export async function recentPlanPayments(limit = 30): Promise<(PlanPayment & { tenantId: string })[]> {
  const snap = await orders().orderBy("paidAt", "desc").limit(limit).get();
  return snap.docs.map((d) => ({ ...toPayment(d.id, d.data() as PlanOrder), tenantId: (d.data() as PlanOrder).tenantId }));
}

/** When a company's account is deleted: the payments stay for the accounts, without the phone number. */
export async function forgetPayer(tenantId: string): Promise<void> {
  const snap = await orders().where("tenantId", "==", tenantId).get();
  for (const doc of snap.docs) {
    if (doc.get("status") === "pending") await terminateCashfreeOrder(remoteId(doc.id)).catch(() => null);
    await doc.ref.update({ phone: null, closed: true });
  }
}

// --- emails -----------------------------------------------------------------

async function accountEmail(tenantId: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("admins").select("email").eq("id", tenantId).maybeSingle<{ email: string }>();
  return data?.email ?? null;
}

/** Never throws: the payment is already recorded. */
async function tellAboutPayment(order: PlanOrder): Promise<void> {
  const label = mailerPlan(order.plan).label;
  const amount = `₹${(order.amountPaise / 100).toLocaleString("en-IN")}`;
  try {
    const email = await accountEmail(order.tenantId);
    const message = order.status === "paid"
      ? `We received ${amount} for the Event Mailer ${label} plan. It runs until ${planEndsLabel(order.paidUntil!)}. It doesn't renew by itself; we'll remind you before it ends.`
      : `We received ${amount} for the Event Mailer ${label} plan. We need to check it by hand and will contact you.`;
    await sendMailerPlanNotification({ to: email, subject: "Event Mailer payment received", message });
  } catch (err) {
    console.error("[mailer] couldn't send a payment notice", { name: (err as Error)?.name });
  }
}

/** Emails companies whose paid plan ends within 3 days, once per end date. Called by the daily job. */
export async function remindEndingPlans(nowMs = Date.now(), mayRemind?: (tenantId: string) => Promise<boolean>): Promise<number> {
  let reminded = 0;
  for (const tenant of await mailerFirestore().collection("mailerTenants").listDocuments()) {
    try {
      if (mayRemind && !(await mayRemind(tenant.id))) continue;
      const ref = planRef(tenant.id);
      const due = await mailerFirestore().runTransaction(async (tx) => {
        const record = (await tx.get(ref)).data() as PlanRecord | undefined;
        if (!record?.paidUntil || record.remindedFor === record.paidUntil) return null;
        const left = Date.parse(record.paidUntil) - nowMs;
        if (left <= 0 || left > REMIND_DAYS * DAY_MS) return null;
        // Marked first: a missed reminder is better than one every half hour.
        tx.update(ref, { remindedFor: record.paidUntil });
        return record;
      });
      if (!due) continue;
      const message = `Your Event Mailer ${mailerPlan(due.plan).label} plan ends on ${planEndsLabel(due.paidUntil!)}. To keep it, pay for another month under Plan & usage in the Mailer. Otherwise you move to the Free plan; your contacts and campaigns stay.`;
      await sendMailerPlanNotification({ to: await accountEmail(tenant.id), subject: "Your Event Mailer plan ends soon", message });
      reminded += 1;
    } catch (err) {
      console.error("[mailer] couldn't send a plan reminder", { name: (err as Error)?.name });
    }
  }
  return reminded;
}
