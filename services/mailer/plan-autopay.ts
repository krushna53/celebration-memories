import "server-only";
import { randomUUID } from "node:crypto";

import {
  cancelCashfreeSubscription, createCashfreeSubscription, getCashfreeSubscription, getCashfreeSubscriptionPayments,
  type CashfreeSubscription, type CashfreeSubscriptionPayment,
} from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { sendMailerPlanNotification } from "@/lib/email";
import { autopaySwitchedOn, autopayTerms, type PlanAutopay } from "@/lib/mailer/autopay";
import { mailerPlan, planEndsLabel, type MailerPlanId, type PlanRecord } from "@/lib/mailer/plans";
import { MailerError } from "@/features/mailer/repository/types";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import { accountEmail, checkoutEnvironment, checkoutInput, giveMonth, isMissing, planOrders, SET_BY_HAND_MESSAGE, setByHand, tellAboutPayment, type PlanOrder } from "@/services/mailer/plan-orders";
import { autopayRef, planRef } from "@/services/mailer/plan-usage";
import { withPaymentAlert } from "@/services/payment-alerts";

/**
 * Automatic monthly payments for a Mailer plan (Cashfree Subscriptions: UPI
 * Autopay or card).
 *   mailerAutopays/{id}                                 the arrangement with Cashfree (kept for the accounts)
 *   mailerPlanOrders/{id}_{cashfree payment}            every payment it took or failed to take
 *   mailerTenants/{tenantId}/billing/autopay            PlanAutopay + autopayId, only while it's on
 *   mailerTenants/{tenantId}/billing/autopayCheckout    { autopayId } — the latest one started
 *
 * Like one-time payments, nothing is believed until Cashfree itself is asked:
 * the webhook, the customer coming back and the half-hourly job
 * (sweepAutopays) are only reasons to ask.
 *
 * Turning it off is saved here first and then sent to Cashfree, and repeated
 * by the job until Cashfree confirms, so nobody keeps being charged because
 * one request failed. A month that was charged anyway is always given.
 */

export const AUTOPAY_PREFIX = "mailerap_";
const AUTOPAY_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const SESSION_MINUTES = 30;
const HOUR_MS = 3_600_000;
const YEARS = 10;
/** Asked per run of the job, so it stays within the function's time limit. */
const SWEEP_LIMIT = 25;

/** "stopping": turned off here, not yet confirmed by Cashfree. */
type AutopayStatus = "pending" | "active" | "stopping" | "ended";

interface Autopay {
  tenantId: string;
  plan: MailerPlanId;
  /** Taken every month. */
  amountPaise: number;
  /** Taken while setting up: the first month, or (paysMonth false) the refunded ₹1. */
  payNowPaise: number;
  paysMonth: boolean;
  environment: "sandbox" | "production";
  status: AutopayStatus;
  phone: string | null;
  createdAt: string;
  firstChargeAt: string;
  activatedAt?: string;
  endedAt?: string;
  checkedAt?: string;
  nextChargeAt?: string | null;
  /** Turned off here (by the customer, the owner, or a newer one replacing it): never on again. */
  stopRequested?: boolean;
  /** The company deleted its account. */
  closed?: boolean;
}

type AutopayPointer = PlanAutopay & { autopayId: string };

/** Cashfree's states in which nothing can be charged any more. */
const ENDED = new Set(["CANCELLED", "CUSTOMER_CANCELLED", "COMPLETED", "EXPIRED", "LINK_EXPIRED", "CARD_EXPIRED"]);
/** Approved, but charges are waiting for the customer or the bank. */
const PAUSED = new Set(["CUSTOMER_PAUSED", "PAUSED", "ON_HOLD"]);

const autopays = () => mailerFirestore().collection("mailerAutopays");
const autopayCheckoutRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("billing").doc("autopayCheckout");
const remoteId = (id: string) => AUTOPAY_PREFIX + id;
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

export async function planAutopay(tenantId: string): Promise<PlanAutopay | null> {
  const p = (await autopayRef(tenantId).get()).data() as AutopayPointer | undefined;
  return p ? { plan: p.plan, amountInr: p.amountInr, state: p.state, nextChargeAt: p.nextChargeAt } : null;
}

// --- what Cashfree says ------------------------------------------------------

/**
 * Asks Cashfree about it, records its payments and brings our side up to
 * date. Safe to repeat. `tenantId` limits it to that company's own (null when
 * there's no such one).
 */
export async function reconcileAutopay(id: string, tenantId?: string): Promise<AutopayStatus | null> {
  if (!AUTOPAY_ID.test(id)) return null;
  const autopay = (await autopays().doc(id).get()).data() as Autopay | undefined;
  if (!autopay || (tenantId && autopay.tenantId !== tenantId)) return null;
  if ((await checkoutEnvironment()) !== autopay.environment) throw new Error("This automatic payment belongs to a different Cashfree environment.");

  let remote: CashfreeSubscription;
  try {
    remote = await getCashfreeSubscription(remoteId(id));
  } catch (err) {
    // Never reached Cashfree (we stopped in between), so nobody can have approved it.
    if (!isMissing(err) || autopay.activatedAt || Date.now() - Date.parse(autopay.createdAt) < 2 * 60_000) throw err;
    return end(id);
  }
  const payments = await getCashfreeSubscriptionPayments(remoteId(id));
  // One bad payment must not hide the others, or keep a cancelled one looking active.
  let problem: unknown = null;
  for (const payment of payments) {
    try {
      await recordPayment(id, autopay, payment);
    } catch (err) {
      problem ??= err;
    }
  }
  const status = await syncStatus(id, remote);
  if (problem) throw problem;
  return status;
}

async function end(id: string): Promise<AutopayStatus> {
  await autopays().doc(id).update({ status: "ended", endedAt: new Date().toISOString() });
  return "ended";
}

/** Saves one payment once, and gives the month it pays for. */
async function recordPayment(id: string, autopay: Autopay, payment: CashfreeSubscriptionPayment): Promise<void> {
  const setUp = payment.payment_type === "AUTH";
  const succeeded = payment.payment_status === "SUCCESS";
  if ((!setUp && payment.payment_type !== "CHARGE") || (!succeeded && payment.payment_status !== "FAILED")) return;
  const paymentId = String(payment.cf_payment_id);
  if (!/^[\w-]{1,64}$/.test(paymentId)) throw new Error("Cashfree returned an invalid payment ID.");
  const amountPaise = Math.round(payment.payment_amount * 100);
  if (succeeded && amountPaise !== (setUp ? autopay.payNowPaise : autopay.amountPaise)) throw new Error("The verified payment doesn't match the automatic payment.");

  const ref = planOrders().doc(`${id}_${paymentId}`);
  const known = (await ref.get()).get("status") as PlanOrder["status"] | undefined;
  if (known && !(known === "failed" && succeeded)) return;

  const started = payment.payment_initiated_date ? Date.parse(payment.payment_initiated_date) : NaN;
  const base = {
    tenantId: autopay.tenantId, plan: autopay.plan, amountPaise, currency: "INR", environment: autopay.environment, phone: null, autopayId: id,
    createdAt: new Date(Number.isNaN(started) ? Date.now() : started).toISOString(),
  } satisfies Omit<PlanOrder, "status">;

  if (!succeeded) {
    await ref.set({ ...base, status: "failed", failure: (payment.failure_details?.failure_reason ?? "").slice(0, 300) } satisfies PlanOrder);
    if (!setUp) await tellAboutFailure(autopay);
    return;
  }
  if (setUp && !autopay.paysMonth) {
    await ref.set({ ...base, status: "check" } satisfies PlanOrder);
    return;
  }

  await withPaymentAlert({
    reference: `mailer:${id}_${paymentId}`,
    item: `Event Mailer ${mailerPlan(autopay.plan).label} plan, one month (automatic payment)`,
    amountMinor: amountPaise,
    currency: "INR",
    payer: { email: await accountEmail(autopay.tenantId).catch(() => null), phone: autopay.phone },
    details: autopay.environment === "sandbox" ? ["Test payment"] : [],
    adminPath: "/admin/mailer-plans",
  }, async () => {
    const done = await mailerFirestore().runTransaction(async (tx) => {
      const [orderSnap, autopaySnap] = await tx.getAll(ref, autopays().doc(id));
      const status = orderSnap!.get("status") as PlanOrder["status"] | undefined;
      if (status === "paid" || status === "review") return { status, order: null };
      const closed = Boolean(autopaySnap!.get("closed"));
      const given = await giveMonth(tx, { tenantId: autopay.tenantId, plan: autopay.plan, closed }, `autopay:${id}`);
      const order: PlanOrder = { ...base, ...given, ...(closed ? { closed } : {}) };
      tx.set(ref, order);
      return { status: given.status, order };
    });
    if (done.order) await tellAboutPayment(done.order);
    return done.status;
  });
}

const future = (value: string | null | undefined) => {
  const at = value ? Date.parse(value) : NaN;
  return at > Date.now() ? new Date(at).toISOString() : null;
};

/** Copies Cashfree's status here: on, paused, ended — or cancels it there when it was turned off here. */
async function syncStatus(id: string, remote: CashfreeSubscription): Promise<AutopayStatus> {
  const ref = autopays().doc(id);
  const ended = ENDED.has(remote.subscription_status);
  const approved = remote.subscription_status === "ACTIVE" || PAUSED.has(remote.subscription_status);
  const nextChargeAt = future(remote.next_schedule_date) ?? future(remote.subscription_first_charge_time);

  const result = await mailerFirestore().runTransaction(async (tx) => {
    const autopay = (await tx.get(ref)).data() as Autopay;
    const [pointerSnap, planSnap] = await tx.getAll(autopayRef(autopay.tenantId), planRef(autopay.tenantId));
    const pointer = pointerSnap!.data() as AutopayPointer | undefined;
    const now = Date.now();
    const checkedAt = new Date(now).toISOString();
    const current = pointer?.autopayId === id;

    if (ended) {
      if (autopay.status !== "ended") tx.update(ref, { status: "ended", endedAt: checkedAt, checkedAt });
      if (current) tx.delete(autopayRef(autopay.tenantId));
      // Cancelled in the UPI app, or by the bank: tell them, because the plan now ends.
      return { status: "ended" as const, autopay, news: current ? ("ended" as const) : null, replaced: null };
    }
    if (autopay.stopRequested || autopay.closed || (approved && setByHand(planSnap!.data() as PlanRecord | undefined, now))) {
      tx.update(ref, { status: "stopping", stopRequested: true, checkedAt });
      if (current) tx.delete(autopayRef(autopay.tenantId));
      return { status: "stopping" as const, autopay, news: null, replaced: null };
    }
    if (!approved) {
      tx.update(ref, { checkedAt });
      return { status: autopay.status, autopay, news: null, replaced: null };
    }
    const replaced = pointer && !current ? pointer.autopayId : null;
    tx.update(ref, { status: "active", nextChargeAt, checkedAt, ...(autopay.activatedAt ? {} : { activatedAt: checkedAt }) });
    // Only one may charge: the one it replaces is cancelled right after this.
    if (replaced) tx.update(autopays().doc(replaced), { status: "stopping", stopRequested: true });
    tx.set(autopayRef(autopay.tenantId), {
      autopayId: id, plan: autopay.plan, amountInr: autopay.amountPaise / 100, state: remote.subscription_status === "ACTIVE" ? "on" : "paused", nextChargeAt,
    } satisfies AutopayPointer);
    return { status: "active" as const, autopay, news: autopay.activatedAt ? null : ("on" as const), replaced };
  });

  if (result.replaced) await cancelRemote(result.replaced);
  if (result.status === "stopping") return cancelRemote(id);
  if (result.news === "on") await tell(result.autopay, "Automatic payments are on", `Automatic payments are on for your Event Mailer ${mailerPlan(result.autopay.plan).label} plan: ${rupees(result.autopay.amountPaise)} every month, starting ${planEndsLabel(nextChargeAt ?? result.autopay.firstChargeAt)}. You can turn them off at any time under Plan & usage in the Mailer.`);
  if (result.news === "ended") await tell(result.autopay, "Automatic payments have stopped", `Automatic payments for your Event Mailer ${mailerPlan(result.autopay.plan).label} plan have been cancelled or have expired at your bank or UPI app. You keep the plan for the days you've paid for. To keep it longer, pay or turn on automatic payments again under Plan & usage in the Mailer.`);
  return result.status;
}

/** Cancels it at Cashfree. When that doesn't work now, it stays "stopping" and the job tries again. */
async function cancelRemote(id: string): Promise<AutopayStatus> {
  try {
    const remote = await cancelCashfreeSubscription(remoteId(id));
    if (ENDED.has(remote.subscription_status)) return end(id);
  } catch (err) {
    console.error("[mailer] couldn't cancel an automatic payment yet", { name: (err as Error)?.name });
  }
  return "stopping";
}

// --- the customer --------------------------------------------------------------

/**
 * Opens Cashfree's page to approve monthly payments for `plan`, picking up an
 * unfinished one. `shownInr` is what the customer was told they pay now.
 */
export async function startAutopay(tenantId: string, plan: unknown, phone: unknown, email: string | null, shownInr: unknown): Promise<{ sessionId: string; environment: Autopay["environment"] }> {
  if (!autopaySwitchedOn()) throw new MailerError("Automatic payments aren't available yet. You can pay for one month instead.");
  const { chosen, cleanPhone, environment } = await checkoutInput(plan, phone);
  if (!email) throw new MailerError("Your account needs an email address for automatic payments.");

  const previousId = (await autopayCheckoutRef(tenantId).get()).get("autopayId") as string | undefined;
  const previous = previousId ? ((await autopays().doc(previousId).get()).data() as Autopay | undefined) : undefined;
  const now = Date.now();
  const terms = autopayTerms((await planRef(tenantId).get()).data() as PlanRecord | undefined, chosen.id, now);
  if (shownInr !== terms.payNowInr) throw new MailerError("The amount has changed. Refresh this page to see the new one.");

  if (previousId && previous?.status === "pending") {
    const remote = await getCashfreeSubscription(remoteId(previousId)).catch(() => null);
    const same = previous.plan === chosen.id && previous.amountPaise === chosen.priceInr * 100 && previous.payNowPaise === terms.payNowInr * 100 && previous.paysMonth === terms.paysMonth && previous.environment === environment;
    const open = now - Date.parse(previous.createdAt) < (SESSION_MINUTES - 5) * 60_000;
    if (same && open && remote?.subscription_status === "INITIALIZED" && remote.subscription_session_id) return { sessionId: remote.subscription_session_id, environment };
    const status = await reconcileAutopay(previousId).catch(() => "pending" as const);
    if (status === "active") throw new MailerError("Your automatic payment has just been approved. Refresh this page to see it.");
    if (status === "pending" && remote?.subscription_status !== "INITIALIZED") throw new MailerError("Your earlier approval is still being checked. Please try again in a few minutes.");
    if (status === "pending") await requestStop(previousId);
  }

  const id = randomUUID();
  await mailerFirestore().runTransaction(async (tx) => {
    const [latest, planSnap, pointerSnap] = await tx.getAll(autopayCheckoutRef(tenantId), planRef(tenantId), autopayRef(tenantId));
    if ((latest!.get("autopayId") as string | undefined) !== previousId) throw new MailerError("A payment was just started in another tab. Finish it there, or refresh this page.");
    if (setByHand(planSnap!.data() as PlanRecord | undefined, now)) throw new MailerError(SET_BY_HAND_MESSAGE);
    if ((pointerSnap!.data() as AutopayPointer | undefined)?.plan === chosen.id) throw new MailerError("Automatic payments are already on for this plan.");
    tx.set(autopays().doc(id), {
      tenantId, plan: chosen.id, amountPaise: chosen.priceInr * 100, payNowPaise: terms.payNowInr * 100, paysMonth: terms.paysMonth,
      environment, status: "pending", phone: cleanPhone, createdAt: new Date(now).toISOString(), firstChargeAt: terms.firstChargeAt,
    } satisfies Autopay);
    tx.set(autopayCheckoutRef(tenantId), { autopayId: id });
  });

  try {
    const expires = new Date(now);
    expires.setUTCFullYear(expires.getUTCFullYear() + YEARS);
    const remote = await createCashfreeSubscription({
      subscriptionId: remoteId(id),
      idempotencyKey: id,
      planName: `EveryMoment Mailer ${chosen.label}`,
      amount: chosen.priceInr,
      payNow: terms.payNowInr,
      refundPayNow: !terms.paysMonth,
      firstChargeAt: terms.firstChargeAt,
      expiresAt: expires.toISOString(),
      sessionExpiresAt: new Date(now + SESSION_MINUTES * 60_000).toISOString(),
      customerPhone: cleanPhone,
      customerEmail: email,
      returnUrl: `${SITE_URL.replace(/\/$/, "")}/api/mailer/autopay-return?id=${id}`,
    });
    if (!remote.subscription_session_id) throw new Error("Cashfree didn't open the subscription.");
    return { sessionId: remote.subscription_session_id, environment };
  } catch (err) {
    // The approval page was never shown, so nobody can approve it.
    console.error("[mailer] couldn't open an automatic payment", { name: (err as Error)?.name, message: (err as Error)?.message });
    await end(id).catch(() => null);
    throw new MailerError("Couldn't open the payment page. Please try again, or pay for one month instead.");
  }
}

/** After coming back from Cashfree. "off": it wasn't approved. */
export async function checkAutopay(tenantId: string, id: unknown): Promise<"on" | "pending" | "off"> {
  let status: AutopayStatus | null;
  try {
    status = typeof id === "string" ? await reconcileAutopay(id, tenantId) : null;
  } catch (err) {
    console.error("[mailer] couldn't check an automatic payment", { name: (err as Error)?.name });
    throw new MailerError("Couldn't check your automatic payment just now. If you approved it, this page updates by itself.");
  }
  if (!status) throw new MailerError("We couldn't find that automatic payment.");
  return status === "active" ? "on" : status === "pending" ? "pending" : "off";
}

/** Marks it as turned off and cancels it at Cashfree. */
async function requestStop(id: string): Promise<AutopayStatus> {
  const ref = autopays().doc(id);
  const go = await mailerFirestore().runTransaction(async (tx) => {
    const autopay = (await tx.get(ref)).data() as Autopay | undefined;
    if (!autopay || autopay.status === "ended") return false;
    const pointer = (await tx.get(autopayRef(autopay.tenantId))).data() as AutopayPointer | undefined;
    tx.update(ref, { status: "stopping", stopRequested: true });
    if (pointer?.autopayId === id) tx.delete(autopayRef(autopay.tenantId));
    return true;
  });
  return go ? cancelRemote(id) : "ended";
}

/**
 * Turns automatic payments off; the paid days stay. "stopping": saved, but
 * Cashfree hasn't confirmed yet, and the job keeps asking.
 */
export async function stopAutopay(tenantId: string): Promise<"off" | "stopping"> {
  const id = (await autopayRef(tenantId).get()).get("autopayId") as string | undefined;
  if (!id) return "off";
  return (await requestStop(id)) === "ended" ? "off" : "stopping";
}

/** When a company's account is deleted: stops every automatic payment. What was arranged stays for the accounts, without the phone number. */
export async function forgetAutopays(tenantId: string): Promise<void> {
  const snap = await autopays().where("tenantId", "==", tenantId).get();
  for (const doc of snap.docs) {
    await doc.ref.update({ phone: null, closed: true });
    if (doc.get("status") !== "ended") await requestStop(doc.id);
  }
}

/**
 * Called by the half-hourly job, in case a webhook never came: finishes
 * cancellations, follows up on approvals, and looks for due charges.
 */
export async function sweepAutopays(nowMs = Date.now()): Promise<number> {
  const age = (at: string | null | undefined) => (at ? nowMs - Date.parse(at) : Infinity);
  const found = await Promise.all((["stopping", "pending", "active"] as const).map((status) => autopays().where("status", "==", status).get()));
  const due = found.flatMap((snap) => snap.docs).filter((doc) => {
    const a = doc.data() as Autopay;
    if (a.status === "active") return age(a.checkedAt) > (a.nextChargeAt && age(a.nextChargeAt) < 0 ? 24 : 3) * HOUR_MS;
    return a.status === "stopping" || age(a.createdAt) > 10 * 60_000;
  });
  // Least recently checked first within each group, so a long list still gets round to everyone.
  const rank = { stopping: 0, pending: 1, active: 2, ended: 3 } as const;
  const list = due
    .map((doc) => ({ id: doc.id, a: doc.data() as Autopay }))
    .sort((x, y) => rank[x.a.status] - rank[y.a.status] || (x.a.checkedAt ?? "").localeCompare(y.a.checkedAt ?? ""))
    .slice(0, SWEEP_LIMIT);
  await Promise.all(
    list.map(async ({ id, a }) => {
      try {
        const status = await reconcileAutopay(id);
        // Left on the approval page for a day: close it.
        if (status === "pending" && age(a.createdAt) > 24 * HOUR_MS) await requestStop(id);
      } catch (err) {
        console.error("[mailer] couldn't check an automatic payment", { name: (err as Error)?.name });
      }
    }),
  );
  return list.length;
}

// --- emails -------------------------------------------------------------------

/** Never throws. */
async function tell(autopay: Autopay, subject: string, message: string): Promise<void> {
  try {
    await sendMailerPlanNotification({ to: await accountEmail(autopay.tenantId), subject, message });
  } catch (err) {
    console.error("[mailer] couldn't send an automatic payment notice", { name: (err as Error)?.name });
  }
}

async function tellAboutFailure(autopay: Autopay): Promise<void> {
  if (autopay.closed) return;
  await tell(autopay, "Your Event Mailer payment didn't go through", `We couldn't take ${rupees(autopay.amountPaise)} for your Event Mailer ${mailerPlan(autopay.plan).label} plan. Your bank may try again later today. To be sure you keep the plan, use "Add a month" under Plan & usage in the Mailer. Otherwise you move to the Free plan after your paid days; your contacts and campaigns stay.`);
}
