"use server";

import { getClientUser } from "@/features/client-access/server";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { createCashfreeOrder, getCashfreeOrder, terminateCashfreeOrder } from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { weddingPublicationPriceFor } from "@/lib/wedding-publication";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { getEventBySlug } from "@/services/events";
import { reconcileWeddingPublication, weddingOrderPrefix, type WeddingPublicationOrder } from "@/services/wedding-publication-orders";
import { weddingDesignsHref, weddingPreviewCatalog } from "./preview-catalog";

export async function startWeddingCheckout(designSlug: string, phone: string) {
  try {
    const user = await getClientUser();
    const selected = weddingPreviewCatalog.find((design) => design.slug === designSlug);
    if (!user || !selected) return { error: "Sign in with a verified email and choose a wedding design." };
    const normalizedPhone = phone.replace(/[\s()-]/g, "");
    if (!/^\+?[0-9]{10,15}$/.test(normalizedPhone)) return { error: "Enter a mobile number with its country code." };

    const event = await getEventBySlug(PUNJABI_DEMO_SLUG);
    if (!event || event.pageStatus !== "published" || event.templateSlug !== "punjabi-wedding") return { error: "This invitation is unavailable." };
    const db = supabaseAdmin();
    const { data: publisher, error: publisherError } = await db.from("wedding_publication_publishers").select("user_id")
      .eq("event_id", event.id).eq("user_id", user.id).maybeSingle();
    if (publisherError || !publisher) return { error: "This account cannot publish to the existing wedding invitation." };
    const config = await cashfreeSettings();
    if (config.environment !== "production" || !config.appId || !config.secretKey) return { error: "Live checkout is unavailable." };

    const snapshot = { weddingTheme: selected.theme, openingStyle: selected.opening, coupleCaricature: "theme-default" };
    if (event.designConfig?.weddingTheme === snapshot.weddingTheme && event.designConfig.openingStyle === snapshot.openingStyle) {
      const { data: previous, error: previousError } = await db.from("wedding_publication_orders").select("id")
        .eq("event_id", event.id).eq("user_id", user.id).eq("design_slug", designSlug).eq("status", "published").limit(1).maybeSingle();
      if (previousError) return { error: "Could not check for an existing payment." };
      if (previous) return { error: "This design has already been paid for and published." };
    }
    const find = () => db.from("wedding_publication_orders").select("*")
      .eq("event_id", event.id).eq("status", "pending").maybeSingle<WeddingPublicationOrder>();
    const existing = await find();
    let order = existing.data;
    if (existing.error) return { error: "Could not prepare checkout." };
    if (order && order.user_id !== user.id) return { error: "Another checkout is already pending for this invitation." };
    if (order) {
      let status = await reconcileWeddingPublication(order.id, user.id).catch(() => "pending");
      // The buyer's own unpaid order for another design (or an older version of the invitation):
      // close it at Cashfree and start again rather than make them wait for it to expire.
      if (status === "pending" && (order.design_slug !== designSlug || Date.parse(order.event_version) !== Date.parse(event.updatedAt))) {
        await terminateCashfreeOrder(weddingOrderPrefix + order.id).catch(() => undefined);
        status = await reconcileWeddingPublication(order.id, user.id).catch(() => "pending");
      }
      if (status === "expired") order = null;
      else if (status === "published" || status === "review") return { error: "The prior payment has already been received. Check its publication status." };
      else if (Date.parse(order.event_version) !== Date.parse(event.updatedAt)) return { error: "The invitation changed during an earlier checkout. Wait for that order to expire before paying." };
      else if (order.design_slug !== designSlug) return { error: "An order for another design is pending. Complete it or wait for it to expire before changing designs." };
    }
    const fresh = !order;
    if (!order) {
      const inserted = await db.from("wedding_publication_orders").insert({
        event_id: event.id, user_id: user.id, event_version: event.updatedAt, design_slug: selected.slug,
        snapshot, customer_phone: normalizedPhone,
      }).select("*").single<WeddingPublicationOrder>();
      order = inserted.data;
      if (!order) return { error: "Could not start checkout. Refresh and try again." };
    }
    // An order already open at Cashfree is paid in its own session (sending it again could differ from the first request).
    const open = fresh ? null : await getCashfreeOrder(weddingOrderPrefix + order.id).catch(() => null);
    const price = weddingPublicationPriceFor(selected.slug);
    if (open?.order_status === "ACTIVE" && open.payment_session_id) {
      if (Math.round(open.order_amount * 100) === price.amountPaise && open.order_currency === price.currency) return { sessionId: open.payment_session_id };
      // The price changed since that order was made: close it so the next try starts a new one at today's price.
      await terminateCashfreeOrder(open.order_id).catch(() => undefined);
      return { error: "The price changed since your earlier checkout. Refresh the page and pay again." };
    }
    const remote = await createCashfreeOrder({
      orderId: weddingOrderPrefix + order.id, idempotencyKey: order.id,
      amount: price.amountPaise / 100, currency: price.currency,
      customerId: user.id, customerPhone: order.customer_phone, customerEmail: user.email,
      returnUrl: `${SITE_URL}${weddingDesignsHref}/${selected.slug}/checkout?order=${order.id}`,
      // An unpaid order closes after 30 minutes, so it never holds the invitation for long.
      expiresAt: fresh ? new Date(Date.now() + 30 * 60_000).toISOString() : undefined,
      notifyUrl: `${SITE_URL}/api/webhooks/cashfree`,
    });
    if (remote.order_status !== "ACTIVE") return { error: "This payment session is no longer active. Refresh the checkout page." };
    return { sessionId: remote.payment_session_id };
  } catch {
    return { error: "Cashfree checkout could not be opened. Try again." };
  }
}
