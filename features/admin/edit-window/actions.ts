"use server";

import { editUnlockPrice } from "@/lib/wedding-publication";
import { requireAdminForEvent } from "@/services/admin-auth";
import { getEventEditWindow } from "@/services/event-edit-window";
import { getEventById } from "@/services/events";
import { openOrderCheckout } from "@/services/order-checkout";

/** A host pays to reopen editing on their event's page after its free window closed. */
export async function startEventEditCheckout(eventId: string, phone: string): Promise<{ sessionId?: string; error?: string }> {
  try {
    const admin = await requireAdminForEvent(eventId);
    if ((await getEventEditWindow(eventId)).open) return { error: "Editing is already open. Refresh the page." };
    const event = await getEventById(eventId);
    if (!event) return { error: "This event is unavailable." };
    return await openOrderCheckout({ user: { id: admin.id, email: admin.email }, event }, phone,
      { kind: "edit", designSlug: "edit", price: editUnlockPrice, returnPath: "/admin/edit-unlock" });
  } catch {
    return { error: "Cashfree checkout could not be opened. Try again." };
  }
}
