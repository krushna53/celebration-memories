import "server-only";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { createHmac, timingSafeEqual } from "node:crypto";

export type CashfreeEnvironment = "sandbox" | "production";
export interface CashfreeOrder {
  order_id: string;
  order_status: string;
  order_amount: number;
  order_currency: string;
  payment_session_id: string;
}

async function cashfreeRequest<T>(path: string, input?: object, idempotencyKey?: string, method?: "PATCH"): Promise<T> {
  const { appId, secretKey, environment } = await cashfreeSettings();
  if (!appId || !secretKey) throw new Error("Cashfree is not configured.");
  if (!["sandbox", "production"].includes(environment)) throw new Error("Invalid Cashfree environment.");
  const baseUrl = environment === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";
  const response = await fetch(`${baseUrl}${path}`, {
    method: method ?? (input ? "POST" : "GET"),
    headers: {
      "Content-Type": "application/json",
      "x-api-version": "2025-01-01",
      "x-client-id": appId,
      "x-client-secret": secretKey,
      ...(idempotencyKey ? { "x-idempotency-key": idempotencyKey } : {}),
    },
    body: input ? JSON.stringify(input) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Cashfree request failed (${response.status}). Please check the merchant API logs.`);
  return await response.json() as T;
}

async function orderRequest(path: string, input?: object, idempotencyKey?: string, method?: "PATCH"): Promise<CashfreeOrder> {
  const order = await cashfreeRequest<CashfreeOrder>(path, input, idempotencyKey, method);
  if (!order.order_id || !order.order_status || !Number.isFinite(order.order_amount) || !order.order_currency) {
    throw new Error("Cashfree returned an invalid order.");
  }
  return order;
}

/** Call only after authorizing the purchaser and calculating price from server records.
 * Persist orderId and idempotencyKey before the first request; reuse both on retries.
 */
export async function createCashfreeOrder(input: {
  orderId: string; idempotencyKey: string; amount: number; currency: string;
  customerId: string; customerPhone: string; customerEmail?: string; returnUrl: string; notifyUrl?: string;
  /** When Cashfree closes the unpaid order (at least 15 minutes ahead). Derive it from a stored time so retries send the same body. */
  expiresAt?: string;
}): Promise<CashfreeOrder> {
  if (!/^[A-Za-z0-9_-]{3,45}$/.test(input.orderId)) throw new Error("Invalid Cashfree order ID.");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.idempotencyKey)) throw new Error("A stable UUID idempotency key is required.");
  if (!Number.isFinite(input.amount) || input.amount < 1 || Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.000001) throw new Error("Invalid payment amount.");
  if (!/^[A-Z]{3}$/.test(input.currency)) throw new Error("Invalid payment currency.");
  if (!/^\+?[0-9]{10,15}$/.test(input.customerPhone)) throw new Error("A valid customer phone number is required.");
  const returnUrl = new URL(input.returnUrl);
  const siteUrl = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://everymoment.in");
  if (returnUrl.origin !== siteUrl.origin) throw new Error("Invalid payment return URL.");
  const order = await orderRequest("/orders", {
    order_id: input.orderId, order_amount: input.amount, order_currency: input.currency,
    customer_details: { customer_id: input.customerId, customer_phone: input.customerPhone, customer_email: input.customerEmail },
    order_meta: { return_url: returnUrl.toString(), ...(input.notifyUrl ? { notify_url: input.notifyUrl } : {}) },
    ...(input.expiresAt ? { order_expiry_time: new Date(input.expiresAt).toISOString() } : {}),
  }, input.idempotencyKey);
  if (!order.payment_session_id || order.order_id !== input.orderId) throw new Error("Cashfree did not return the expected checkout session.");
  return order;
}

export async function getCashfreeOrder(orderId: string): Promise<CashfreeOrder> {
  if (!/^[A-Za-z0-9_-]{3,45}$/.test(orderId)) throw new Error("Invalid Cashfree order ID.");
  return orderRequest(`/orders/${encodeURIComponent(orderId)}`);
}

/** Closes an unpaid order so it can no longer be paid. Cashfree refuses when a payment on it is in progress or done. */
export async function terminateCashfreeOrder(orderId: string): Promise<CashfreeOrder> {
  if (!/^[A-Za-z0-9_-]{3,45}$/.test(orderId)) throw new Error("Invalid Cashfree order ID.");
  return orderRequest(`/orders/${encodeURIComponent(orderId)}`, { order_status: "TERMINATED" }, undefined, "PATCH");
}

/** A redirect or client callback alone never proves payment. */
export function isCashfreeOrderPaid(order: CashfreeOrder, expected: { orderId: string; amount: number; currency: string }): boolean {
  return order.order_id === expected.orderId && order.order_status === "PAID" && order.order_currency === expected.currency &&
    Number.isFinite(order.order_amount) && Math.round(order.order_amount * 100) === Math.round(expected.amount * 100);
}

/** Verify the original body before parsing JSON. The consuming webhook must also
 * deduplicate payment IDs and apply paid-state changes transactionally.
 */
export async function verifyCashfreeWebhook(rawBody: string, timestamp: string | null, signature: string | null): Promise<boolean> {
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  const { secretKey } = await cashfreeSettings();
  if (!secretKey) return false;
  const expected = createHmac("sha256", secretKey).update(timestamp + rawBody).digest("base64");
  const received = Buffer.from(signature);
  const calculated = Buffer.from(expected);
  return received.length === calculated.length && timingSafeEqual(received, calculated);
}

// --- Subscriptions (automatic monthly payments) -----------------------------
// https://www.cashfree.com/docs/payments/subscription/create

export interface CashfreeSubscription {
  subscription_id: string;
  subscription_status: string;
  subscription_session_id?: string;
  subscription_first_charge_time?: string | null;
  next_schedule_date?: string | null;
}

export interface CashfreeSubscriptionPayment {
  cf_payment_id: string | number;
  /** AUTH: setting the subscription up. CHARGE: a monthly payment. */
  payment_type: "AUTH" | "CHARGE";
  payment_status: string;
  payment_amount: number;
  payment_initiated_date?: string | null;
  failure_details?: { failure_reason?: string | null } | null;
}

const SUBSCRIPTION_ID = /^[A-Za-z0-9_-]{3,100}$/;

/** "2027-01-28T10:00:00+05:30": Cashfree keeps subscription times in India time. */
const istTime = (iso: string) => `${new Date(Date.parse(iso) + 5.5 * 3_600_000).toISOString().slice(0, 19)}+05:30`;

function subscriptionPath(id: string): string {
  if (!SUBSCRIPTION_ID.test(id)) throw new Error("Invalid Cashfree subscription ID.");
  return `/subscriptions/${encodeURIComponent(id)}`;
}

function checkSubscription(subscription: CashfreeSubscription, id: string): CashfreeSubscription {
  if (subscription.subscription_id !== id || !subscription.subscription_status) throw new Error("Cashfree returned an invalid subscription.");
  return subscription;
}

/**
 * A fixed amount every month by UPI Autopay or card. `payNow` is taken while
 * the customer approves it. The mandate's maximum is the monthly amount, so
 * nothing larger can ever be charged.
 */
export async function createCashfreeSubscription(input: {
  subscriptionId: string; idempotencyKey: string; planName: string; amount: number; payNow: number; refundPayNow: boolean;
  firstChargeAt: string; expiresAt: string; sessionExpiresAt: string;
  customerPhone: string; customerEmail: string; returnUrl: string;
}): Promise<CashfreeSubscription> {
  subscriptionPath(input.subscriptionId);
  return checkSubscription(await cashfreeRequest<CashfreeSubscription>("/subscriptions", {
    subscription_id: input.subscriptionId,
    customer_details: { customer_email: input.customerEmail, customer_phone: input.customerPhone },
    plan_details: {
      plan_name: input.planName, plan_type: "PERIODIC", plan_currency: "INR", plan_amount: input.amount, plan_max_amount: input.amount,
      plan_intervals: 1, plan_interval_type: "MONTH",
    },
    authorization_details: { authorization_amount: input.payNow, authorization_amount_refund: input.refundPayNow, payment_methods: ["upi", "card"] },
    subscription_meta: { return_url: input.returnUrl, notification_channel: ["EMAIL", "SMS"], session_id_expiry: istTime(input.sessionExpiresAt) },
    subscription_first_charge_time: istTime(input.firstChargeAt),
    subscription_expiry_time: istTime(input.expiresAt),
  }, input.idempotencyKey), input.subscriptionId);
}

export async function getCashfreeSubscription(id: string): Promise<CashfreeSubscription> {
  return checkSubscription(await cashfreeRequest<CashfreeSubscription>(subscriptionPath(id)), id);
}

export async function getCashfreeSubscriptionPayments(id: string): Promise<CashfreeSubscriptionPayment[]> {
  const payments = await cashfreeRequest<CashfreeSubscriptionPayment[]>(`${subscriptionPath(id)}/payments`);
  if (!Array.isArray(payments)) throw new Error("Cashfree returned invalid subscription payments.");
  return payments;
}

/** Ends it for good; Cashfree refuses when it has already ended. */
export async function cancelCashfreeSubscription(id: string): Promise<CashfreeSubscription> {
  return checkSubscription(await cashfreeRequest<CashfreeSubscription>(`${subscriptionPath(id)}/manage`, { subscription_id: id, action: "CANCEL" }), id);
}
