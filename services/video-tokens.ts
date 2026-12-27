import "server-only";

import { randomUUID } from "node:crypto";

import { createCashfreeOrder, getCashfreeOrder, isCashfreeOrderPaid, type CashfreeOrder } from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isRendererUnpaid, videoTokenPack, type VideoAllowance, type VideoKind } from "@/lib/video-tokens";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { customerEmail, withPaymentAlert } from "@/services/payment-alerts";

/**
 * Buying and reading video tokens. Tokens are only added after asking
 * Cashfree itself about the order; the browser coming back and the webhook
 * are just reasons to ask. Spending is in the database (start_video_charge),
 * called by the render Edge Functions and, for guest reels, by
 * features/admin/reels/actions.ts.
 */

export const VIDEO_TOKEN_ORDER_PREFIX = "vtoken_";
const ORDER_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const CHECKOUT_MINUTES = 30;
const MAX_OPEN_CHECKOUTS = 10;
const HOUR_MS = 3_600_000;

type OrderStatus = "pending" | "paid" | "expired" | "review";

interface TokenOrder {
  id: string;
  admin_id: string | null;
  tokens: number;
  amount_paise: number;
  currency: string;
  environment: "sandbox" | "production";
  status: OrderStatus;
  created_at: string;
  paid_at: string | null;
}

/** An error whose message is safe to show the host. */
export class VideoTokenError extends Error {}

/** Test payments only count while developing: on the real site they'd hand out tokens for free. */
async function checkoutEnvironment(): Promise<TokenOrder["environment"] | null> {
  const { appId, secretKey, environment } = await cashfreeSettings();
  if (!appId || !secretKey) return null;
  return environment === "production" || process.env.NODE_ENV !== "production" ? environment : null;
}

/** True when the last render was refused because our Shotstack account needs paying: don't sell what we can't deliver. */
async function rendererPaused(): Promise<boolean> {
  const { data } = await supabaseAdmin()
    .from("video_charges")
    .select("refund_reason")
    .gte("created_at", new Date(Date.now() - 24 * HOUR_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ refund_reason: string | null }>();
  return isRendererUnpaid(data?.refund_reason);
}

/** Whether tokens can be bought right now. */
export async function videoTokensOnSale(): Promise<boolean> {
  const [environment, paused] = await Promise.all([checkoutEnvironment().catch(() => null), rendererPaused()]);
  return environment !== null && !paused;
}

export async function videoTokenBalance(adminId: string): Promise<number> {
  const { data, error } = await supabaseAdmin().from("video_token_wallets").select("balance").eq("admin_id", adminId).maybeSingle<{ balance: number }>();
  if (error) throw new Error(`Couldn't read the token balance: ${error.message}`);
  return data?.balance ?? 0;
}

const LIMIT_COLUMN: Record<VideoKind, string> = {
  slideshow: "slideshow_video_generation_limit",
  video_edit: "video_editor_generation_limit",
  guest_reel: "guest_reel_render_limit",
};

/** Gives back videos that were started and never finished, so they can be made again. */
export async function releaseStuckVideos(eventId: string): Promise<void> {
  const { error } = await supabaseAdmin().rpc("release_stuck_videos", { p_event: eventId });
  if (error) console.error("release_stuck_videos failed:", error.message);
}

/** What `adminId` can still render on this event. The database checks again when a render starts. */
export async function videoAllowance(eventId: string, kind: VideoKind, adminId: string): Promise<VideoAllowance> {
  const db = supabaseAdmin();
  await releaseStuckVideos(eventId);

  const [event, used, balance] = await Promise.all([
    db.from("events").select(LIMIT_COLUMN[kind]).eq("id", eventId).single<Record<string, number>>(),
    db.from("video_charges").select("id", { count: "exact", head: true }).eq("event_id", eventId).eq("kind", kind).eq("tokens", 0).eq("status", "charged"),
    videoTokenBalance(adminId),
  ]);
  if (event.error || used.error) throw new Error(`Couldn't read the video allowance: ${(event.error ?? used.error)!.message}`);
  const includedLimit = event.data[LIMIT_COLUMN[kind]] ?? 0;
  return { includedLimit, includedLeft: Math.max(0, includedLimit - (used.count ?? 0)), balance };
}

export interface VideoCharge {
  status: "free" | "paid" | "insufficient" | "unknown_length" | "duplicate";
  tokens: number;
  balance?: number | null;
}

/** Takes an included video or tokens for one render. Marking the job 'error' gives it back. */
export async function startVideoCharge(input: { kind: VideoKind; ref: string; eventId: string; adminId: string; seconds: number }): Promise<VideoCharge> {
  const { data, error } = await supabaseAdmin().rpc("start_video_charge", {
    p_kind: input.kind, p_ref: input.ref, p_event: input.eventId, p_admin: input.adminId, p_seconds: input.seconds,
  });
  if (error) throw new Error(`Couldn't charge for the video: ${error.message}`);
  return data as VideoCharge;
}

// ---------------------------------------------------------------------------
// Buying
// ---------------------------------------------------------------------------

async function expire(id: string): Promise<OrderStatus> {
  const { error } = await supabaseAdmin().from("video_token_orders").update({ status: "expired" }).eq("id", id).eq("status", "pending");
  if (error) throw error;
  return "expired";
}

/**
 * Asks Cashfree about the order and adds the tokens if it's paid. Safe to
 * repeat. `adminId` limits it to that person's orders (null: no such order).
 */
export async function reconcileVideoTokenOrder(id: string, adminId?: string): Promise<OrderStatus | null> {
  if (!ORDER_ID.test(id)) return null;
  const db = supabaseAdmin();
  const { data: order, error } = await db.from("video_token_orders").select("*").eq("id", id).maybeSingle<TokenOrder>();
  if (error) throw error;
  if (!order || (adminId && order.admin_id !== adminId)) return null;
  if (order.status === "paid" || order.status === "review") return order.status;
  if ((await checkoutEnvironment()) !== order.environment) throw new Error("This payment belongs to a different Cashfree environment.");

  const remoteId = VIDEO_TOKEN_ORDER_PREFIX + id;
  let remote: CashfreeOrder;
  try {
    remote = await getCashfreeOrder(remoteId);
  } catch (err) {
    // Never reached Cashfree (we stopped in between), so nobody can have paid it.
    const missing = err instanceof Error && err.message.includes("(404)");
    if (!missing || Date.now() - Date.parse(order.created_at) < 2 * 60_000) throw err;
    return expire(id);
  }
  if (isCashfreeOrderPaid(remote, { orderId: remoteId, amount: order.amount_paise / 100, currency: order.currency })) {
    return withPaymentAlert({
      reference: `video-tokens:${id}`,
      item: `Video tokens (${order.tokens})`,
      amountMinor: order.amount_paise,
      currency: order.currency,
      payer: { email: order.admin_id ? await customerEmail(order.admin_id) : null },
      details: order.environment === "sandbox" ? ["Test payment"] : [],
      adminPath: "/admin/video-tokens",
    }, async () => {
      const confirmed = await db.rpc("confirm_video_token_order", { target: id });
      if (confirmed.error) throw confirmed.error;
      return confirmed.data as OrderStatus;
    });
  }
  if (remote.order_status === "PAID") throw new Error("The verified payment doesn't match the order.");
  return ["EXPIRED", "TERMINATED"].includes(remote.order_status) ? expire(id) : order.status;
}

/** Opens Cashfree's payment page for one pack. */
export async function startVideoTokenCheckout(admin: { id: string; email: string }, packId: unknown, phone: unknown): Promise<{ sessionId: string; environment: TokenOrder["environment"] }> {
  const pack = videoTokenPack(packId);
  if (!pack) throw new VideoTokenError("Pick a token pack.");
  const cleanPhone = typeof phone === "string" ? phone.replace(/[\s()-]/g, "") : "";
  if (!/^\+?\d{10,15}$/.test(cleanPhone)) throw new VideoTokenError("Enter a mobile number, with its country code if it isn't Indian.");
  const environment = await checkoutEnvironment();
  if (!environment) throw new VideoTokenError("Online payment isn't available right now. Please contact us.");
  if (await rendererPaused()) throw new VideoTokenError("Video making is paused right now, so tokens aren't on sale. Please try again later.");

  const db = supabaseAdmin();
  const now = Date.now();
  const open = await db.from("video_token_orders").select("id", { count: "exact", head: true })
    .eq("admin_id", admin.id).eq("status", "pending").gte("created_at", new Date(now - CHECKOUT_MINUTES * 60_000).toISOString());
  if ((open.count ?? 0) >= MAX_OPEN_CHECKOUTS) throw new VideoTokenError("You've opened the payment page many times. Please wait half an hour and try again.");

  const id = randomUUID();
  const { error } = await db.from("video_token_orders").insert({ id, admin_id: admin.id, tokens: pack.tokens, amount_paise: pack.priceInr * 100, currency: "INR", environment });
  if (error) throw new Error(`Couldn't record the token order: ${error.message}`);

  const site = SITE_URL.replace(/\/$/, "");
  try {
    const remote = await createCashfreeOrder({
      orderId: VIDEO_TOKEN_ORDER_PREFIX + id,
      idempotencyKey: id,
      amount: pack.priceInr,
      currency: "INR",
      customerId: admin.id,
      customerPhone: cleanPhone,
      customerEmail: admin.email || undefined,
      returnUrl: `${site}/admin/video-tokens?order=${id}`,
      notifyUrl: `${site}/api/webhooks/cashfree`,
      expiresAt: new Date(now + CHECKOUT_MINUTES * 60_000).toISOString(),
    });
    if (remote.order_status !== "ACTIVE") throw new Error("Cashfree didn't open the order.");
    return { sessionId: remote.payment_session_id, environment };
  } catch (err) {
    // The payment page was never shown, so this order can't be paid.
    console.error("[video-tokens] couldn't open a checkout:", err instanceof Error ? err.message : err);
    await expire(id).catch(() => null);
    throw new VideoTokenError("Couldn't open the payment page. Please try again.");
  }
}

/** Checks payments that were started recently and never confirmed (closed tab, missed webhook). */
export async function settleOpenVideoTokenOrders(adminId: string): Promise<void> {
  const { data } = await supabaseAdmin().from("video_token_orders").select("id")
    .eq("admin_id", adminId).eq("status", "pending").gte("created_at", new Date(Date.now() - 72 * HOUR_MS).toISOString())
    .order("created_at", { ascending: false }).limit(3).returns<{ id: string }[]>();
  await Promise.all((data ?? []).map((o) => reconcileVideoTokenOrder(o.id, adminId).catch((err: unknown) => {
    console.error("[video-tokens] couldn't check a payment:", err instanceof Error ? err.message : err);
  })));
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export interface VideoTokenEntry {
  id: string;
  at: string;
  /** Bought, or spent on this kind of video. */
  what: "bought" | VideoKind;
  tokens: number;
  amountInr: number | null;
  /** The video failed, so its tokens came back. */
  refunded: boolean;
}

/** One person's token purchases and paid videos, newest first. */
export async function videoTokenHistory(adminId: string, limit = 50): Promise<VideoTokenEntry[]> {
  const db = supabaseAdmin();
  const [orders, charges] = await Promise.all([
    db.from("video_token_orders").select("id, tokens, amount_paise, paid_at").eq("admin_id", adminId).eq("status", "paid")
      .order("paid_at", { ascending: false }).limit(limit).returns<{ id: string; tokens: number; amount_paise: number; paid_at: string }[]>(),
    db.from("video_charges").select("id, kind, tokens, status, created_at").eq("admin_id", adminId).gt("tokens", 0)
      .order("created_at", { ascending: false }).limit(limit).returns<{ id: string; kind: VideoKind; tokens: number; status: string; created_at: string }[]>(),
  ]);
  return [
    ...(orders.data ?? []).map((o): VideoTokenEntry => ({ id: o.id, at: o.paid_at, what: "bought", tokens: o.tokens, amountInr: o.amount_paise / 100, refunded: false })),
    ...(charges.data ?? []).map((c): VideoTokenEntry => ({ id: c.id, at: c.created_at, what: c.kind, tokens: c.tokens, amountInr: null, refunded: c.status === "refunded" })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

/** For the platform owner: tokens hosts have paid for and not used yet, which Shotstack credit must cover. */
export async function outstandingVideoTokens(): Promise<number> {
  const { data } = await supabaseAdmin().from("video_token_wallets").select("balance").gt("balance", 0).returns<{ balance: number }[]>();
  return (data ?? []).reduce((sum, w) => sum + w.balance, 0);
}
