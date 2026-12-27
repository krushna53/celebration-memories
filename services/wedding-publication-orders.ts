import "server-only";

import { revalidatePath } from "next/cache";
import { getCashfreeOrder, isCashfreeOrderPaid } from "@/lib/cashfree";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { editUnlockPrice, weddingPublicationPriceFor } from "@/lib/wedding-publication";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { customerEmail, withPaymentAlert } from "@/services/payment-alerts";

export const weddingOrderPrefix = "wedding_";
export const weddingIdPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export interface WeddingPublicationOrder {
  id: string;
  user_id: string;
  design_slug: string;
  event_id: string;
  event_version: string;
  customer_phone: string;
  guided_review: boolean;
  kind: "publish" | "edit";
  status: "paid" | "pending" | "published" | "review" | "expired";
}

export async function getWeddingPublicationOrder(id: string, userId?: string) {
  if (!weddingIdPattern.test(id)) return null;
  let query = supabaseAdmin().from("wedding_publication_orders").select("*").eq("id", id);
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle<WeddingPublicationOrder>();
  if (error) throw error;
  return data;
}

export async function reconcileWeddingPublication(id: string, userId?: string) {
  const order = await getWeddingPublicationOrder(id, userId);
  if (!order || order.status === "paid" || order.status === "published" || order.status === "review") return order?.status;
  if ((await cashfreeSettings()).environment !== "production") throw new Error("Production Cashfree configuration is required.");

  const orderId = weddingOrderPrefix + id;
  const verified = await getCashfreeOrder(orderId);
  const price = order.kind === "edit" ? editUnlockPrice : weddingPublicationPriceFor(order.design_slug);
  if (isCashfreeOrderPaid(verified, { orderId, amount: price.amountPaise / 100, currency: price.currency })) {
    const confirm = order.kind === "edit" ? "confirm_event_edit_payment"
      : order.guided_review ? "confirm_guided_wedding_payment" : "confirm_wedding_publication";
    const { data: event } = await supabaseAdmin().from("events").select("honoree_name").eq("id", order.event_id).maybeSingle<{ honoree_name: string }>();
    return withPaymentAlert({
      reference: `wedding:${id}`,
      item: order.kind === "edit" ? "Edit unlock" : `Wedding design (${order.design_slug})`,
      amountMinor: price.amountPaise, currency: price.currency,
      payer: { email: await customerEmail(order.user_id), phone: order.customer_phone },
      details: event ? [`Event: ${event.honoree_name}`] : [],
      adminPath: order.kind === "edit" ? "/admin/editing" : "/admin/events",
    }, async () => {
      const { data, error } = await supabaseAdmin().rpc(confirm, { target: id });
      if (error) throw error;
      if (data === "published") revalidatePath(`/events/${PUNJABI_DEMO_SLUG}`, "layout");
      return data as WeddingPublicationOrder["status"];
    });
  }
  if (verified.order_status === "PAID") throw new Error("The verified payment does not match the checkout amount.");
  if (["EXPIRED", "TERMINATED"].includes(verified.order_status)) {
    const { error } = await supabaseAdmin().from("wedding_publication_orders").update({ status: "expired" })
      .eq("id", id).eq("status", "pending");
    if (error) throw error;
    return "expired";
  }
  return order.status;
}
