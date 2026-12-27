"use server";

import { revalidatePath } from "next/cache";
import { isReservedSlug, isValidSlug, slugify } from "@/lib/slug";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { editUnlockPrice, weddingPublicationPriceFor } from "@/lib/wedding-publication";
import { openOrderCheckout } from "@/services/order-checkout";
import { notifyOwnersOfWeddingChange } from "@/services/admin-notifications";
import { grantEventHost } from "@/services/event-hosts";
import { setActiveEventOverrideId } from "@/lib/admin-active-event";
import { GARDEN_TEMPLATE, getGuidedWedding } from "./guided-store";
import { readWeddingDraftForm, removeReplacedArtwork, weddingEventValues } from "./guided-values";
import { guidedDesignSlug, weddingDesignSlugFor } from "./preview-catalog";

type Checkout = { sessionId?: string; error?: string };

/** Pay for the couple's own saved invitation. Payment unlocks publishing; it never publishes by itself. */
export async function startGuidedWeddingCheckout(eventId: string, phone: string): Promise<Checkout> {
  try {
    const found = await getGuidedWedding(eventId);
    if (!found) return { error: "Sign in to the account that saved this invitation." };
    if (found.paid) return { error: "This invitation is already paid for. Refresh the page to publish it." };
    const designSlug = guidedDesignSlug(found.event);
    return await openOrderCheckout(found, phone, { kind: "publish", designSlug, price: weddingPublicationPriceFor(designSlug), returnPath: `/account/weddings/${eventId}` });
  } catch {
    return { error: "Cashfree checkout could not be opened. Try again." };
  }
}

/** After the free editing window: pay to reopen editing on a live invitation. */
export async function startWeddingEditCheckout(eventId: string, phone: string): Promise<Checkout> {
  try {
    const found = await getGuidedWedding(eventId);
    if (!found?.published) return { error: "Sign in to the account that published this invitation." };
    if (found.canEdit) return { error: "Editing is already open. Refresh the page." };
    return await openOrderCheckout(found, phone, { kind: "edit", designSlug: "edit", price: editUnlockPrice, returnPath: `/account/weddings/${eventId}` });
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
  if (isReservedSlug(slug)) return { success: false, error: `everymoment.in/events/${slug} is already taken. Try another.` };
  if (!isValidSlug(slug)) return { success: false, error: "Use 3–80 letters, numbers or hyphens for the web address." };

  const { data, error } = await supabaseAdmin().rpc("publish_guided_wedding", {
    target: found.event.id, actor: found.user.id, expected_version: found.event.updatedAt, new_slug: slug,
  });
  if (error?.code === "23505") return { success: false, error: `everymoment.in/events/${slug} is already taken. Try another.` };
  if (error || !data) return { success: false, error: "Your invitation could not be published. Refresh the page and try again." };
  // Live invitations are run from the EveryMoment admin too (guest list, RSVPs, invites, memories).
  await grantEventHost(found.user, found.event.id).catch((err) => console.error("grantEventHost failed:", err));
  revalidatePath(`/events/${slug}`, "layout");
  revalidatePath(`/account/weddings/${found.event.id}`);
  return { success: true, slug };
}

/** The couple's own editor: save their invitation (a live one updates at once) while editing is open. */
export async function saveGuidedWeddingEdits(eventId: string, form: FormData): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const found = await getGuidedWedding(eventId);
    if (!found) return { success: false, error: "Sign in to the account that owns this invitation." };
    if (!found.canEdit) return { success: false, error: "The editing window has closed. Unlock editing from your account page." };
    const { event, paidOrder } = found;
    if (event.templateSlug === GARDEN_TEMPLATE) return { success: false, error: "Edit this website from your account page." };
    const input = await readWeddingDraftForm(form, event, { fromDemo: false });
    if ("error" in input) return { success: false, error: input.error };
    if (paidOrder) {
      const chosen = weddingDesignSlugFor(input.draft.fields.weddingTheme, input.draft.fields.openingStyle);
      if (weddingPublicationPriceFor(chosen).amountPaise > weddingPublicationPriceFor(paidOrder.design_slug).amountPaise) {
        return { success: false, error: "That design costs more than the one you paid for. Choose another design." };
      }
    }

    const previous = event.designConfig ?? {};
    const { values, uploaded, replaced, names } = await weddingEventValues(event.id, input, previous);
    // Both names changed on a live invitation: let the platform owner know (one fee, one wedding).
    const renamed = found.published && previous.bride !== input.draft.fields.bride && previous.groom !== input.draft.fields.groom;
    const db = supabaseAdmin();
    // getGuidedWedding already checked this user is the couple or on the wedding's team with full access.
    const saved = await db.from("events").update({ ...values, ...(renamed ? { wedding_names_changed_at: new Date().toISOString() } : {}) })
      .eq("id", event.id).eq("guided_wedding", true).select("id").maybeSingle();
    if (saved.error || !saved.data) {
      if (uploaded.length) await db.storage.from("gallery").remove(uploaded);
      return { success: false, error: "Your changes could not be saved. Try again." };
    }
    for (const [before, now] of replaced) await removeReplacedArtwork(event.id, before, now);
    if (renamed) {
      await notifyOwnersOfWeddingChange({ eventId: event.id, title: "Wedding couple renamed",
        body: `${previous.bride} & ${previous.groom} is now ${names} (everymoment.in/events/${event.slug}).` }).catch(() => undefined);
    }
    revalidatePath(`/events/${event.slug}`, "layout");
    revalidatePath(`/account/weddings/${event.id}`);
    return { success: true };
  } catch {
    return { success: false, error: "Your changes could not be saved. Try again." };
  }
}

/**
 * "Manage guests & RSVPs" (or "Add family & team"): open the EveryMoment admin on this wedding — its overview,
 * or the Team page with the add form open — linking the couple as its host if publishing didn't.
 */
export async function openWeddingAdmin(eventId: string, target: "overview" | "team" = "overview"): Promise<{ success: true; href: string } | { success: false; error: string }> {
  const found = await getGuidedWedding(eventId);
  if (!found?.published) return { success: false, error: "Publish your invitation first." };
  try {
    // Team members already hold full access to this wedding; only the couple may need linking.
    if (found.buyer) await grantEventHost(found.user, found.event.id);
    await setActiveEventOverrideId(found.event.id);
    return { success: true, href: target === "team" ? "/admin/team?add=1" : "/admin" };
  } catch {
    return { success: false, error: "The guest dashboard could not be opened. Try again." };
  }
}
