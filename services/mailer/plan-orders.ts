import "server-only";
import { randomUUID } from "node:crypto";
import type { Transaction } from "firebase-admin/firestore";

import { createCashfreeOrder, getCashfreeOrder, isCashfreeOrderPaid, terminateCashfreeOrder, type CashfreeOrder } from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { sendMailerPlanNotification } from "@/lib/email";
import { currentPlan, isMailerPlanId, mailerPlan, paidUntilAfter, planEndsLabel, type MailerPlan, type MailerPlanId, type PlanPayment, type PlanRecord } from "@/lib/mailer/plans";
import type { PlanAutopay, PlanTransaction } from "@/lib/mailer/autopay";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MailerError } from "@/features/mailer/repository/types";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import { autopayRef, planRef } from "@/services/mailer/plan-usage";
import { withPaymentAlert } from "@/services/payment-alerts";

/**
 * Paying for a Mailer plan with Cashfree, one month at a time. Automatic
 * monthly payments are in plan-autopay.ts; what they take is recorded here too.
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

/** "failed" and "check" (the refunded ₹1) only happen on automatic payments. */
type OrderStatus = "pending" | "paid" | "review" | "expired" | "failed" | "check";
type CheckoutStatus = Exclude<OrderStatus, "failed" | "check">;

export interface PlanOrder {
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
  /** Taken by this automatic payment (mailerAutopays/{autopayId}). */
  autopayId?: string;
  /** Why it failed, in the bank's words. */
  failure?: string;
}

export const planOrders = () => mailerFirestore().collection("mailerPlanOrders");
const checkoutRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("billing").doc("checkout");
const remoteId = (id: string) => MAILER_ORDER_PREFIX + id;

/** Test payments only count while developing: on the real site they'd hand out plans for free. */
export async function checkoutEnvironment(): Promise<PlanOrder["environment"] | null> {
  const { appId, secretKey, environment } = await cashfreeSettings();
  if (!appId || !secretKey) return null;
  return environment === "production" || process.env.NODE_ENV !== "production" ? environment : null;
}

export async function planCheckoutReady(): Promise<boolean> {
  return (await checkoutEnvironment().catch(() => null)) !== null;
}

export const isMissing = (err: unknown) => err instanceof Error && err.message.includes("(404)");

/**
 * Asks Cashfree about the order and gives the plan if it's paid. Safe to
 * repeat. `tenantId` limits it to that company's orders (null when there's
 * no such order).
 */
export async function reconcileMailerOrder(id: string, tenantId?: string): Promise<CheckoutStatus | null> {
  if (!ORDER_ID.test(id)) return null;
  const ref = planOrders().doc(id);
  const order = (await ref.get()).data() as PlanOrder | undefined;
  if (!order || (tenantId && order.tenantId !== tenantId)) return null;
  if (order.autopayId) return null;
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
  return ["EXPIRED", "TERMINATED"].includes(remote.order_status) ? expire(id) : (order.status as CheckoutStatus);
}

async function expire(id: string): Promise<CheckoutStatus> {
  const ref = planOrders().doc(id);
  return mailerFirestore().runTransaction(async (tx) => {
    const status = (await tx.get(ref)).get("status") as CheckoutStatus;
    if (status !== "pending") return status;
    tx.update(ref, { status: "expired" });
    return "expired";
  });
}

/** One paid month of the order's plan. The transaction can't read anything after this. Returns what to save on the order. */
export async function giveMonth(tx: Transaction, order: Pick<PlanOrder, "tenantId" | "plan" | "closed">, setBy: string): Promise<{ status: "paid" | "review"; paidAt: string; paidUntil?: string }> {
  const record = (await tx.get(planRef(order.tenantId))).data() as PlanRecord | undefined;
  const now = Date.now();
  const paidAt = new Date(now).toISOString();
  // A plan set by hand has no end date, and a deleted company has no plan: the owner decides what this payment is for.
  if (order.closed || setByHand(record, now)) return { status: "review", paidAt };
  const paidUntil = paidUntilAfter(record, order.plan, now);
  tx.set(planRef(order.tenantId), { plan: order.plan, paidUntil, setBy, setAt: paidAt } satisfies PlanRecord);
  return { status: "paid", paidAt, paidUntil };
}

/** Gives the plan for a verified payment, once. */
async function confirm(id: string): Promise<CheckoutStatus> {
  const ref = planOrders().doc(id);
  const done = await mailerFirestore().runTransaction(async (tx) => {
    const order = (await tx.get(ref)).data() as PlanOrder;
    if (order.status === "paid" || order.status === "review") return { order, isNew: false };
    const given = await giveMonth(tx, order, `payment:${id}`);
    tx.update(ref, given);
    return { order: { ...order, ...given }, isNew: true };
  });
  if (done.isNew) await tellAboutPayment(done.order);
  return done.order.status as CheckoutStatus;
}

/** Checks what the customer picked and typed, for one month and for automatic payments. */
export async function checkoutInput(plan: unknown, phone: unknown): Promise<{ chosen: MailerPlan; cleanPhone: string; environment: PlanOrder["environment"] }> {
  if (!isMailerPlanId(plan) || plan === "free") throw new MailerError("Pick a plan.");
  const chosen = mailerPlan(plan);
  if (!chosen.onSale) throw new MailerError(`The ${chosen.label} plan isn't on sale yet. Please pick another plan.`);
  const cleanPhone = typeof phone === "string" ? phone.replace(/[\s()-]/g, "") : "";
  if (!/^\+?\d{10,15}$/.test(cleanPhone)) throw new MailerError("Enter a mobile number, with its country code if it isn't Indian.");
  const environment = await checkoutEnvironment();
  if (!environment) throw new MailerError("Online payment isn't available yet. Please contact us to change your plan.");
  return { chosen, cleanPhone, environment };
}

/** A plan the owner gave without an end date: only the owner changes it. */
export const setByHand = (record: PlanRecord | undefined, nowMs: number) => currentPlan(record, nowMs).id !== "free" && !record?.paidUntil;
export const SET_BY_HAND_MESSAGE = "EveryMoment set your plan, so please contact us to change it.";

/** Opens Cashfree's payment page for one month of `plan`, picking up an unfinished checkout for the same plan. */
export async function startPlanCheckout(tenantId: string, plan: unknown, phone: unknown, email: string | null): Promise<{ sessionId: string; environment: PlanOrder["environment"] }> {
  const { chosen, cleanPhone, environment } = await checkoutInput(plan, phone);
  const previousId = (await checkoutRef(tenantId).get()).get("orderId") as string | undefined;
  const previous = previousId ? ((await planOrders().doc(previousId).get()).data() as PlanOrder | undefined) : undefined;
  if (previousId && previous?.status === "pending") {
    const remote = await getCashfreeOrder(remoteId(previousId)).catch(() => null);
    const same = previous.plan === chosen.id && previous.amountPaise === chosen.priceInr * 100 && previous.environment === environment;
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
    const [latest, planSnap, autopaySnap] = await tx.getAll(checkoutRef(tenantId), planRef(tenantId), autopayRef(tenantId));
    if ((latest!.get("orderId") as string | undefined) !== previousId) throw new MailerError("A payment was just started in another tab. Finish it there, or refresh this page.");
    const record = planSnap!.data() as PlanRecord | undefined;
    if (setByHand(record, now)) throw new MailerError(SET_BY_HAND_MESSAGE);
    const autopay = autopaySnap!.data() as PlanAutopay | undefined;
    // Otherwise the next automatic payment would switch the plan back.
    if (autopay && autopay.plan !== chosen.id) throw new MailerError("Automatic payments are on for another plan. Turn them off first, or switch them to this plan.");
    tx.set(planOrders().doc(id), {
      tenantId, plan: chosen.id, amountPaise: chosen.priceInr * 100, currency: "INR", environment, status: "pending", phone: cleanPhone, createdAt: new Date(now).toISOString(),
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
export async function checkPlanPayment(tenantId: string, orderId: unknown): Promise<CheckoutStatus> {
  let status: CheckoutStatus | null;
  try {
    status = typeof orderId === "string" ? await reconcileMailerOrder(orderId, tenantId) : null;
  } catch (err) {
    console.error("[mailer] couldn't check a plan payment", { name: (err as Error)?.name });
    throw new MailerError("Couldn't check your payment just now. If you paid, your plan updates by itself.");
  }
  if (!status) throw new MailerError("We couldn't find that payment.");
  return status;
}

const toPayment = (id: string, o: PlanOrder): PlanPayment => ({ id, plan: o.plan, amountInr: o.amountPaise / 100, status: o.status === "review" ? "review" : "paid", paidAt: o.paidAt!, paidUntil: o.paidUntil ?? null, automatic: Boolean(o.autopayId) });

/** A company's payments, newest first. */
export async function planPayments(tenantId: string): Promise<PlanPayment[]> {
  const snap = await planOrders().where("tenantId", "==", tenantId).get();
  return snap.docs
    .map((d) => ({ id: d.id, order: d.data() as PlanOrder }))
    .filter(({ order }) => order.paidAt)
    .map(({ id, order }) => toPayment(id, order))
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt));
}

/** Everything a company paid or tried to pay, newest first. */
export async function planTransactions(tenantId: string): Promise<PlanTransaction[]> {
  const mine = () => planOrders().where("tenantId", "==", tenantId).get();
  let snap = await mine();
  // Payment pages that were left open and have closed since: ask Cashfree how they ended.
  const closedPages = snap.docs.filter((d) => d.get("status") === "pending" && Date.now() - Date.parse(d.get("createdAt") as string) > (CHECKOUT_MINUTES + 5) * 60_000).slice(0, 3);
  if (closedPages.length > 0) {
    await Promise.all(closedPages.map((d) => reconcileMailerOrder(d.id, tenantId).catch(() => null)));
    snap = await mine();
  }
  return snap.docs
    .map((d): PlanTransaction => {
      const o = d.data() as PlanOrder;
      return {
        id: d.id, plan: o.plan, kind: o.autopayId ? "auto" : "once", amountInr: o.amountPaise / 100,
        status: o.status === "expired" ? "unfinished" : o.status,
        at: o.paidAt ?? o.createdAt, paidUntil: o.paidUntil ?? null, reason: o.failure ?? null,
        reference: o.autopayId ? d.id.slice(o.autopayId.length + 1) : remoteId(d.id),
      };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Everyone's latest payments, for the owner. */
export async function recentPlanPayments(limit = 30): Promise<(PlanPayment & { tenantId: string })[]> {
  const snap = await planOrders().orderBy("paidAt", "desc").limit(limit).get();
  return snap.docs.map((d) => ({ ...toPayment(d.id, d.data() as PlanOrder), tenantId: (d.data() as PlanOrder).tenantId }));
}

/** When a company's account is deleted: the payments stay for the accounts, without the phone number. */
export async function forgetPayer(tenantId: string): Promise<void> {
  const snap = await planOrders().where("tenantId", "==", tenantId).get();
  for (const doc of snap.docs) {
    if (doc.get("status") === "pending" && !doc.get("autopayId")) await terminateCashfreeOrder(remoteId(doc.id)).catch(() => null);
    await doc.ref.update({ phone: null, closed: true });
  }
}

// --- emails -----------------------------------------------------------------

export async function accountEmail(tenantId: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("admins").select("email").eq("id", tenantId).maybeSingle<{ email: string }>();
  return data?.email ?? null;
}

/** Never throws: the payment is already recorded. */
export async function tellAboutPayment(order: PlanOrder): Promise<void> {
  const label = mailerPlan(order.plan).label;
  const amount = `₹${(order.amountPaise / 100).toLocaleString("en-IN")}`;
  try {
    const email = await accountEmail(order.tenantId);
    const message = order.status === "paid"
      ? `We received ${amount} for the Event Mailer ${label} plan. It runs until ${planEndsLabel(order.paidUntil!)}. ${order.autopayId ? "The next month is paid automatically. You can turn that off under Plan & usage in the Mailer." : "It doesn't renew by itself; we'll remind you before it ends."}`
      : `We received ${amount} for the Event Mailer ${label} plan. We need to check it by hand and will contact you.`;
    await sendMailerPlanNotification({ to: email, subject: "Event Mailer payment received", message });
  } catch (err) {
    console.error("[mailer] couldn't send a payment notice", { name: (err as Error)?.name });
  }
}

/** Emails companies whose paid plan ends within 3 days, once per end date. Called by the daily job. */
export async function remindEndingPlans(nowMs = Date.now()): Promise<number> {
  let reminded = 0;
  for (const tenant of await mailerFirestore().collection("mailerTenants").listDocuments()) {
    try {
      const ref = planRef(tenant.id);
      const due = await mailerFirestore().runTransaction(async (tx) => {
        const [planSnap, autopaySnap] = await tx.getAll(ref, autopayRef(tenant.id));
        const record = planSnap!.data() as PlanRecord | undefined;
        if (!record?.paidUntil || record.remindedFor === record.paidUntil) return null;
        const left = Date.parse(record.paidUntil) - nowMs;
        if (left <= 0 || left > REMIND_DAYS * DAY_MS) return null;
        // Marked first: a missed reminder is better than one every half hour.
        tx.update(ref, { remindedFor: record.paidUntil });
        const autopay = autopaySnap!.data() as PlanAutopay | undefined;
        // An automatic payment is on its way, and Cashfree tells the customer the day before.
        return autopay?.state === "on" ? null : record;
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
