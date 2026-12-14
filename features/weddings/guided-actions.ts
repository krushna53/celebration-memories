"use server";

import { revalidatePath } from "next/cache";
import { createCashfreeOrder, getCashfreeOrder, terminateCashfreeOrder } from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { isValidSlug, slugify } from "@/lib/slug";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { weddingPublicationPriceFor } from "@/lib/wedding-publication";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { reconcileWeddingPublication, weddingOrderPrefix, type WeddingPublicationOrder } from "@/services/wedding-publication-orders";
import { getGuidedWedding } from "./guided-store";
import { weddingDesignSlugFor } from "./preview-catalog";

/** Pay for the couple's own saved invitation. Payment unlocks publishing; it never publishes by itself. */
export async function startGuidedWeddingCheckout(eventId: string, phone: string): Promise<{ sessionId?: string; error?: string }> {
  try {
    const found = await getGuidedWedding(eventId);
    if (!found) return { error: "Sign in to the account that saved this invitation." };
    if (found.paid) return { error: "This invitation is already paid for. Refresh the page to publish it." };
    const normalizedPhone = phone.replace(/[\s()-]/g, "");
    if (!/^\+?[0-9]{10,15}$/.test(normalizedPhone)) return { error: "Enter a mobile number with its country code." };
    const config = await cashfreeSettings();
    if (config.environment !== "production" || !config.appId || !config.secretKey) return { error: "Live checkout is unavailable." };

    const { user, event } = found;
    const designSlug = weddingDesignSlugFor(event.designConfig?.weddingTheme, event.designConfig?.openingStyle);
    const price = weddingPublicationPriceFor(designSlug);
    const db = supabaseAdmin();
    const pending = await db.from("wedding_publication_orders").select("*")
      .eq("event_id", event.id).eq("status", "pending").maybeSingle<WeddingPublicationOrder>();
    if (pending.error) return { error: "Could not prepare checkout." };
    let order = pending.data;
    if (order) {
      // An earlier unpaid try (maybe for another design): close it and start again at today's price.
      let status = await reconcileWeddingPublication(order.id, user.id).catch(() => "pending");
      if (status === "pending" && order.design_slug !== designSlug) {
        await terminateCashfreeOrder(weddingOrderPrefix + order.id).catch(() => undefined);
        status = await reconcileWeddingPublication(order.id, user.id).catch(() => "pending");
      }
      if (status === "paid" || status === "review") return { error: "Your payment has been received. Refresh the page." };
      if (status === "expired") order = null;
    }
    const fresh = !order;
    if (!order) {
      const inserted = await db.from("wedding_publication_orders").insert({
        event_id: event.id, user_id: user.id, event_version: event.updatedAt, design_slug: designSlug,
        snapshot: { weddingTheme: event.designConfig?.weddingTheme, openingStyle: event.designConfig?.openingStyle },
        customer_phone: normalizedPhone, guided_review: true,
      }).select("*").single<WeddingPublicationOrder>();
      order = inserted.data;
      if (!order) return { error: "Could not start checkout. Refresh and try again." };
    }
    const open = fresh ? null : await getCashfreeOrder(weddingOrderPrefix + order.id).catch(() => null);
    if (open?.order_status === "ACTIVE" && open.payment_session_id) {
      if (Math.round(open.order_amount * 100) === price.amountPaise && open.order_currency === price.currency) return { sessionId: open.payment_session_id };
      await terminateCashfreeOrder(open.order_id).catch(() => undefined);
      return { error: "The price changed since your earlier checkout. Refresh the page and pay again." };
    }
    const remote = await createCashfreeOrder({
      orderId: weddingOrderPrefix + order.id, idempotencyKey: order.id,
      amount: price.amountPaise / 100, currency: price.currency,
      customerId: user.id, customerPhone: order.customer_phone, customerEmail: user.email,
      returnUrl: `${SITE_URL}/account/weddings/${event.id}?order=${order.id}`,
      expiresAt: fresh ? new Date(Date.now() + 30 * 60_000).toISOString() : undefined,
      notifyUrl: `${SITE_URL}/api/webhooks/cashfree`,
    });
    if (remote.order_status !== "ACTIVE") return { error: "This payment session is no longer active. Refresh the page." };
    return { sessionId: remote.payment_session_id };
  } catch {
    return { error: "Cashfree checkout could not be opened. Try again." };
  }
}

/** After payment: give the invitation its own web address and make it live. */
export async function publishGuidedWedding(eventId: string, requestedSlug: string): Promise<{ success: true; slug: string } | { success: false; error: string }> {
  const found = await getGuidedWedding(eventId);
  if (!found) return { success: false, error: "Sign in to the account that saved this invitation." };
  if (!found.paid) return { success: false, error: "Complete the payment before publishing." };
  if (found.published) return { success: true, slug: found.event.slug };
  const slug = slugify(requestedSlug);
  if (!isValidSlug(slug)) return { success: false, error: "Use 3–80 letters, numbers or hyphens for the web address." };

  const { data, error } = await supabaseAdmin().rpc("publish_guided_wedding", {
    target: found.event.id, actor: found.user.id, expected_version: found.event.updatedAt, new_slug: slug,
  });
  if (error?.code === "23505") return { success: false, error: `everymoment.in/events/${slug} is already taken. Try another.` };
  if (error || !data) return { success: false, error: "Your invitation could not be published. Refresh the page and try again." };
  revalidatePath(`/events/${slug}`, "layout");
  revalidatePath(`/account/weddings/${found.event.id}`);
  return { success: true, slug };
}
