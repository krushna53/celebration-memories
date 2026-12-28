"use server";

import { revalidatePath } from "next/cache";

import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { cashfreeSettings } from "@/services/cashfree-settings";
import { createCashfreeOrder } from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { isMailerPlan, mailerCashfreeOrderId } from "@/lib/mailer/plans";
import { planPricePaise, reconcileMailerOrder, type MailerSubscriptionOrder } from "@/services/mailer/subscription";

/** The signed-in, email-verified account — the Mailer tenant whose plan is being paid for. */
async function payer() {
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (!user || user.is_anonymous || !user.email_confirmed_at) throw new Error("Please sign in with a verified email first.");
  return user;
}

/** Same origin as the page in dev (localhost), the real site in production — Cashfree only returns to our own origin. */
function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL).replace(/\/$/, "");
}

/**
 * Starts (or resumes) a Cashfree checkout for one month of a Mailer plan.
 * The price always comes from lib/mailer/plans.ts, never the browser.
 */
export async function startMailerCheckout(plan: string, phone: string): Promise<{ sessionId?: string; environment?: string; error?: string }> {
  try {
    const user = await payer();
    if (!isMailerPlan(plan)) throw new Error("Choose a valid plan.");
    const admin = await supabaseAdmin().from("admins").select("id").eq("id", user.id).maybeSingle<{ id: string }>();
    if (!admin.data) throw new Error("The Event Mailer needs a Business Owner account. Sign up as a Business Owner first.");
    const normalizedPhone = phone.replace(/[\s()-]/g, "");
    if (!/^\+?[0-9]{10,15}$/.test(normalizedPhone)) throw new Error("Enter your phone number with country code.");
    const config = await cashfreeSettings();
    if (!config.appId || !config.secretKey) throw new Error("Payments are not available yet. Please contact support.");

    const db = supabaseAdmin();
    const find = () =>
      db.from("mailer_subscription_orders").select("*").eq("user_id", user.id).eq("plan", plan).eq("environment", config.environment).eq("status", "pending").maybeSingle<MailerSubscriptionOrder>();
    const existing = await find();
    if (existing.error) throw new Error("Could not load your checkout.");
    let order = existing.data;
    // A pending order at an old price (plans changed) is closed and a new one made.
    if (order && order.amount_paise !== planPricePaise(plan)) {
      await db.from("mailer_subscription_orders").update({ status: "expired" }).eq("id", order.id).eq("status", "pending");
      order = null;
    }
    if (!order) {
      const inserted = await db
        .from("mailer_subscription_orders")
        .insert({ user_id: user.id, plan, amount_paise: planPricePaise(plan), environment: config.environment, customer_phone: normalizedPhone })
        .select("*")
        .single<MailerSubscriptionOrder>();
      if (inserted.error && inserted.error.code !== "23505") throw new Error("Could not prepare checkout.");
      order = inserted.data ?? (await find()).data;
    }
    if (!order) throw new Error("Could not prepare checkout. Please try again.");

    const remote = await createCashfreeOrder({
      orderId: mailerCashfreeOrderId(order.id),
      idempotencyKey: order.id,
      amount: order.amount_paise / 100,
      currency: order.currency,
      customerId: user.id,
      customerPhone: order.customer_phone,
      customerEmail: user.email,
      returnUrl: `${siteOrigin()}/account/profile?order=${order.id}`,
      // Cashfree only calls https webhooks; locally the return to /account/profile confirms the payment instead.
      notifyUrl: siteOrigin().startsWith("https://") ? `${siteOrigin()}/api/webhooks/cashfree` : undefined,
    });
    if (remote.order_status !== "ACTIVE") {
      await reconcileMailerOrder(order.id, user.id);
      revalidatePath("/account/profile");
      return { error: "This checkout has finished. Refresh the page to see its status, or start a new payment." };
    }
    return { sessionId: remote.payment_session_id, environment: config.environment };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not start checkout." };
  }
}

export async function refreshMailerPayment(id: string): Promise<{ success?: true; error?: string }> {
  try {
    const user = await payer();
    await reconcileMailerOrder(id, user.id);
    revalidatePath("/account/profile");
    return { success: true };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not check payment." };
  }
}
