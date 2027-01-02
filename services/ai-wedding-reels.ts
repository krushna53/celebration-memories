import "server-only";
import { randomBytes, randomUUID } from "node:crypto";

import { createCashfreeOrder, getCashfreeOrder, isCashfreeOrderPaid, type CashfreeEnvironment, type CashfreeOrder } from "@/lib/cashfree";
import { getReel, hasSampleNames, parseReelDetails, REEL_EDIT_DAYS, REEL_PRICE_PAISE, reelOrderHref, type ReelDetails } from "@/lib/ai-wedding-reels";
import { SITE_URL } from "@/lib/constants";
import { sendReelOrderEmail } from "@/lib/email";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { withPaymentAlert } from "@/services/payment-alerts";

/**
 * Orders for AI 3D wedding reels. The customer has no account: the order's
 * token is their key to the download and to editing their details. Only
 * Cashfree's own answer marks an order as paid.
 */
export const REEL_ORDER_PREFIX = "aireel_";
const CHECKOUT_MINUTES = 30;
const MAX_TRIES_PER_HOUR = 8;
const TOKEN = /^[\w-]{32}$/;
const ORDER_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;

export type ReelOrderStatus = "pending" | "paid" | "expired";

export interface ReelOrder {
  id: string;
  token: string;
  reel_slug: string;
  details: ReelDetails;
  amount_paise: number;
  currency: string;
  environment: CashfreeEnvironment;
  status: ReelOrderStatus;
  name: string;
  email: string;
  phone: string;
  created_at: string;
  paid_at: string | null;
}

export interface ReelCheckout {
  sessionId: string;
  environment: CashfreeEnvironment;
  token: string;
}

/** A problem the customer can read and act on. */
export class ReelOrderError extends Error {}

const table = () => supabaseAdmin().from("ai_reel_orders");
const remoteId = (id: string) => REEL_ORDER_PREFIX + id;
const siteUrl = SITE_URL.replace(/\/$/, "");
const message = (err: unknown) => (err instanceof Error ? err.message : err);

/** Test payments only count while developing: on the real site they'd give reels away. */
async function checkoutEnvironment(): Promise<CashfreeEnvironment | null> {
  const { appId, secretKey, environment } = await cashfreeSettings();
  if (!appId || !secretKey) return null;
  return environment === "production" || process.env.NODE_ENV !== "production" ? (environment as CashfreeEnvironment) : null;
}

export const editableUntil = (order: Pick<ReelOrder, "paid_at">): number => (order.paid_at ? Date.parse(order.paid_at) + REEL_EDIT_DAYS * 86_400_000 : 0);

async function getOrder(token: string): Promise<ReelOrder | null> {
  if (!TOKEN.test(token)) return null;
  const { data, error } = await table().select("*").eq("token", token).maybeSingle<ReelOrder>();
  if (error) throw new Error(error.message);
  return data;
}

/** An order for its own page, checked with Cashfree first if it isn't paid yet. */
export async function checkReelOrder(token: string): Promise<ReelOrder | null> {
  if (!TOKEN.test(token)) return null;
  // Not getOrder: while a page renders, Next.js answers a repeated identical read from
  // memory, and the read after the check would still say "pending".
  const { data, error } = await table().select("id, status").eq("token", token).maybeSingle<Pick<ReelOrder, "id" | "status">>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  if (data.status !== "paid") await reconcileReelOrder(data.id).catch((err: unknown) => console.error("[ai-reels] couldn't check a payment", message(err)));
  return getOrder(token);
}

export async function orderReel(input: { slug: string; details: unknown; name: string; email: string; phone: string; ipHash: string }): Promise<ReelCheckout> {
  const reel = getReel(input.slug);
  if (!reel) throw new ReelOrderError("Please choose a reel.");
  const details = parseReelDetails(reel, input.details);
  if (!details.success) throw new ReelOrderError(details.error);
  if (hasSampleNames(reel, details.data)) throw new ReelOrderError("This still has the sample couple's names. Please add yours first.");
  const environment = await checkoutEnvironment();
  if (!environment) throw new ReelOrderError("Online payment isn't available right now. Please message us on WhatsApp to order.");

  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const tries = await table().select("id", { count: "exact", head: true }).eq("ip_hash", input.ipHash).gte("created_at", hourAgo).in("status", ["pending", "expired"]);
  if (tries.error) throw new Error(tries.error.message);
  if ((tries.count ?? 0) >= MAX_TRIES_PER_HOUR) throw new ReelOrderError("Too many unfinished payments. Please try again in an hour, or message us on WhatsApp.");

  const id = randomUUID();
  const { data: order, error } = await table().insert({
    id, token: randomBytes(24).toString("base64url"), reel_slug: reel.slug, details: details.data, amount_paise: REEL_PRICE_PAISE, environment,
    name: input.name, email: input.email, phone: input.phone, ip_hash: input.ipHash,
  }).select("*").single<ReelOrder>();
  if (error) throw new Error(error.message);

  try {
    const remote = await createCashfreeOrder({
      orderId: remoteId(id),
      idempotencyKey: id,
      amount: order.amount_paise / 100,
      currency: order.currency,
      customerId: id,
      customerPhone: order.phone,
      customerEmail: order.email,
      returnUrl: siteUrl + reelOrderHref(order.token),
      notifyUrl: `${siteUrl}/api/webhooks/cashfree`,
      expiresAt: new Date(Date.parse(order.created_at) + CHECKOUT_MINUTES * 60_000).toISOString(),
    });
    if (remote.order_status !== "ACTIVE") throw new Error(`Cashfree order is ${remote.order_status}`);
    return { sessionId: remote.payment_session_id, environment: order.environment, token: order.token };
  } catch (err) {
    // The payment page was never shown, so nobody can pay for this one.
    console.error("[ai-reels] couldn't open a checkout", message(err));
    await table().update({ status: "expired" }).eq("id", id).eq("status", "pending");
    throw new ReelOrderError("Couldn't open the payment page. Please try again.");
  }
}

/** Back to the payment page of an unfinished order. */
export async function resumeReelCheckout(token: string): Promise<ReelCheckout> {
  const order = await getOrder(token);
  const remote = order?.status === "pending" ? await getCashfreeOrder(remoteId(order.id)).catch(() => null) : null;
  if (!order || remote?.order_status !== "ACTIVE") throw new ReelOrderError("This payment page has closed. Please refresh the page.");
  return { sessionId: remote.payment_session_id, environment: order.environment, token };
}

/** Asks Cashfree about an order and confirms it if it's paid. Safe to repeat. */
export async function reconcileReelOrder(id: string): Promise<ReelOrderStatus | null> {
  if (!ORDER_ID.test(id)) return null;
  const { data: order, error } = await table().select("*").eq("id", id).maybeSingle<ReelOrder>();
  if (error) throw new Error(error.message);
  // An expired one is still checked: a payment can settle just after the page closes.
  if (!order || order.status === "paid") return order?.status ?? null;
  if ((await checkoutEnvironment()) !== order.environment) throw new Error("This payment belongs to a different Cashfree environment.");

  let remote: CashfreeOrder;
  try {
    remote = await getCashfreeOrder(remoteId(id));
  } catch (err) {
    // Never reached Cashfree, so nobody can have paid it.
    const missing = err instanceof Error && err.message.includes("(404)");
    if (!missing || Date.now() - Date.parse(order.created_at) < 2 * 60_000) throw err;
    return expire(id);
  }
  if (isCashfreeOrderPaid(remote, { orderId: remoteId(id), amount: order.amount_paise / 100, currency: order.currency })) {
    return withPaymentAlert({
      reference: `ai-reel:${id}`,
      item: `AI wedding reel: ${getReel(order.reel_slug)?.title ?? order.reel_slug}`,
      amountMinor: order.amount_paise,
      currency: order.currency,
      payer: { name: order.name, email: order.email, phone: order.phone },
      details: [`Couple: ${order.details.first} and ${order.details.second}`, ...(order.environment === "sandbox" ? ["Test payment"] : [])],
      adminPath: reelOrderHref(order.token),
    }, () => confirm(order));
  }
  if (remote.order_status === "PAID") throw new Error("The verified payment doesn't match the order.");
  return ["EXPIRED", "TERMINATED"].includes(remote.order_status) ? expire(id) : order.status;
}

async function expire(id: string): Promise<ReelOrderStatus> {
  const { error } = await table().update({ status: "expired" }).eq("id", id).eq("status", "pending");
  if (error) throw new Error(error.message);
  return "expired";
}

async function confirm(order: ReelOrder): Promise<ReelOrderStatus> {
  // Only the call that changes the row emails the customer.
  const { data, error } = await table().update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", order.id).neq("status", "paid").select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (data) {
    await sendReelOrderEmail({ to: order.email, name: order.name, reelTitle: getReel(order.reel_slug)?.title ?? "AI wedding reel", orderUrl: siteUrl + reelOrderHref(order.token), editDays: REEL_EDIT_DAYS })
      .catch((err: unknown) => console.error("[ai-reels] couldn't email the customer", message(err)));
  }
  return "paid";
}

/** Saves changed details on a paid order. */
export async function saveReelDetails(token: string, input: unknown): Promise<void> {
  const order = await getOrder(token);
  const reel = order && getReel(order.reel_slug);
  if (!order || !reel || order.status !== "paid") throw new ReelOrderError("This order can't be changed. Please refresh the page.");
  if (Date.now() > editableUntil(order)) throw new ReelOrderError(`Details can be changed for ${REEL_EDIT_DAYS} days after paying. Please message us on WhatsApp if something is wrong.`);
  const details = parseReelDetails(reel, input);
  if (!details.success) throw new ReelOrderError(details.error);
  const { error } = await table().update({ details: details.data, updated_at: new Date().toISOString() }).eq("id", order.id).eq("status", "paid");
  if (error) throw new Error(error.message);
}
