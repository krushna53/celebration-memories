"use server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { startVideoTokenCheckout, VideoTokenError } from "@/services/video-tokens";

export type TokenCheckoutResult = { success: true; data: { sessionId: string; environment: "sandbox" | "production" } } | { success: false; error: string };

/** Opens the payment page for one token pack. The tokens go to the signed-in account and work on every event it hosts. */
export async function startTokenCheckoutAction(packId: string, phone: string): Promise<TokenCheckoutResult> {
  try {
    const admin = await getCurrentAdmin();
    if (admin?.role !== "client") return { success: false, error: "Sign in as an event host to buy tokens." };
    return { success: true, data: await startVideoTokenCheckout(admin, packId, phone) };
  } catch (err) {
    if (err instanceof VideoTokenError) return { success: false, error: err.message };
    console.error("startTokenCheckoutAction failed:", err);
    return { success: false, error: "Couldn't open the payment page. Please try again." };
  }
}
