import "server-only";
import { createCashfreeOrder, getCashfreeOrder, terminateCashfreeOrder } from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { reconcileWeddingPublication, weddingOrderPrefix, type WeddingPublicationOrder } from "@/services/wedding-publication-orders";

/**
 * Open (or resume) a Cashfree payment recorded in wedding_publication_orders: a guided wedding's
 * publication, or an edit unlock for any customer event. The caller has already checked the user may pay for it.
 */
export async function openOrderCheckout(
  payer: { user: { id: string; email?: string | null }; event: { id: string; updatedAt: string; designConfig: Record<string, string> | null } },
  phone: string,
  order: { kind: "publish" | "edit"; designSlug: string; price: { amountPaise: number; currency: string }; returnPath: string },
): Promise<{ sessionId?: string; error?: string }> {
  const normalizedPhone = phone.replace(/[\s()-]/g, "");
  if (!/^\+?[0-9]{10,15}$/.test(normalizedPhone)) return { error: "Enter a mobile number with its country code." };
  const config = await cashfreeSettings();
  if (config.environment !== "production" || !config.appId || !config.secretKey) return { error: "Live checkout is unavailable." };

  const { user, event } = payer;
  const db = supabaseAdmin();
  const pending = await db.from("wedding_publication_orders").select("*")
    .eq("event_id", event.id).eq("status", "pending").maybeSingle<WeddingPublicationOrder>();
  if (pending.error) return { error: "Could not prepare checkout." };
  let current = pending.data;
  if (current) {
    // An earlier unpaid try for something else (another design, or the other kind of order): close it and start again.
    let status = await reconcileWeddingPublication(current.id, user.id).catch(() => "pending");
    if (status === "pending" && (current.kind !== order.kind || current.design_slug !== order.designSlug || current.user_id !== user.id)) {
      await terminateCashfreeOrder(weddingOrderPrefix + current.id).catch(() => undefined);
      status = await reconcileWeddingPublication(current.id).catch(() => "pending");
    }
    if (status === "paid" || status === "review") return { error: "Your payment has been received. Refresh the page." };
    if (status === "expired") current = null;
    else if (current.user_id !== user.id) return { error: "Another payment for this event is in progress. Try again in 30 minutes." };
  }
  const fresh = !current;
  if (!current) {
    const inserted = await db.from("wedding_publication_orders").insert({
      event_id: event.id, user_id: user.id, event_version: event.updatedAt, design_slug: order.designSlug, kind: order.kind,
      snapshot: { weddingTheme: event.designConfig?.weddingTheme, openingStyle: event.designConfig?.openingStyle },
      customer_phone: normalizedPhone, guided_review: order.kind === "publish",
    }).select("*").single<WeddingPublicationOrder>();
    current = inserted.data;
    if (!current) return { error: "Could not start checkout. Refresh and try again." };
  }
  const open = fresh ? null : await getCashfreeOrder(weddingOrderPrefix + current.id).catch(() => null);
  if (open?.order_status === "ACTIVE" && open.payment_session_id) {
    if (Math.round(open.order_amount * 100) === order.price.amountPaise && open.order_currency === order.price.currency) return { sessionId: open.payment_session_id };
    await terminateCashfreeOrder(open.order_id).catch(() => undefined);
    return { error: "The price changed since your earlier checkout. Refresh the page and pay again." };
  }
  const separator = order.returnPath.includes("?") ? "&" : "?";
  const remote = await createCashfreeOrder({
    orderId: weddingOrderPrefix + current.id, idempotencyKey: current.id,
    amount: order.price.amountPaise / 100, currency: order.price.currency,
    customerId: user.id, customerPhone: current.customer_phone, customerEmail: user.email ?? undefined,
    returnUrl: `${SITE_URL}${order.returnPath}${separator}order=${current.id}`,
    expiresAt: fresh ? new Date(Date.now() + 30 * 60_000).toISOString() : undefined,
    notifyUrl: `${SITE_URL}/api/webhooks/cashfree`,
  });
  if (remote.order_status !== "ACTIVE") return { error: "This payment session is no longer active. Refresh the page." };
  return { sessionId: remote.payment_session_id };
}
