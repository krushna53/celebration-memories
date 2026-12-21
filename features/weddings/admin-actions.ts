"use server";

import { revalidatePath } from "next/cache";
import { PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE } from "@/features/client-access/wedding-fields";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdminForEvent } from "@/services/admin-auth";
import { getEventEditWindow, lockedMessage } from "@/services/event-edit-window";
import { getEventById } from "@/services/events";
import { readWeddingSettings } from "./settings-data";
import { readWeddingPhoto, removeReplacedArtwork, uploadWeddingPhoto } from "./guided-values";

export async function saveWeddingSettings(eventId: string, _state: { message: string }, form: FormData) {
  try {
    const admin = await requireAdminForEvent(eventId);
    // Everything here is page content, so it follows the editing window (services/event-edit-window.ts).
    if (admin.role !== "owner" && !(await getEventEditWindow(eventId)).open) return { message: lockedMessage };
    const event = await getEventById(eventId);
    if (!event || event.templateSlug !== PUNJABI_TEMPLATE) return { message: "This event does not use the wedding template." };
    if (form.get("version") !== event.updatedAt) return { message: "The event changed. Reload before saving your edits." };
    const result = readWeddingSettings(form);
    if (result.error || !result.settings) return { message: result.error ?? "Check your wedding settings." };
    if (event.slug === PUNJABI_DEMO_SLUG) {
      result.settings.weddingRsvp = String(form.has("weddingRsvp"));
      result.settings.weddingGallery = String(form.has("weddingGallery"));
    }
    const designConfig: Record<string, string> = { ...event.designConfig, ...result.settings };
    // Hero image: an uploaded photo replaces (and a removal clears) both the stored photo and any older image link.
    const previousPhoto = event.designConfig?.heroStoragePath;
    const heroPhoto = form.get("heroPhotoAction");
    let uploaded: string | undefined;
    if (heroPhoto === "replace") {
      const file = form.get("heroPhoto");
      if (!(file instanceof File) || !file.size) return { message: "Choose a JPG, PNG or WebP image." };
      const photo = await readWeddingPhoto(file);
      if ("error" in photo) return { message: photo.error };
      uploaded = await uploadWeddingPhoto(eventId, photo.image);
      designConfig.heroStoragePath = uploaded;
      designConfig.heroImage = "";
    } else if (heroPhoto === "remove") {
      delete designConfig.heroStoragePath;
      designConfig.heroImage = "";
    }
    const { error, data } = await supabaseAdmin().from("events")
      .update({ design_config: designConfig })
      .eq("id", eventId).eq("updated_at", event.updatedAt).select("id").maybeSingle();
    if (error || !data) {
      if (uploaded) await supabaseAdmin().storage.from("gallery").remove([uploaded]);
      return { message: "The wedding settings could not be saved. Reload and try again." };
    }
    if (heroPhoto === "replace" || heroPhoto === "remove") {
      await removeReplacedArtwork(eventId, previousPhoto, designConfig.heroStoragePath).catch((err) => console.error("removeReplacedArtwork failed:", err));
    }
    revalidatePath("/admin/event-settings");
    revalidatePath(`/events/${event.slug}`, "layout");
    return { message: "Wedding settings saved." };
  } catch {
    return { message: "Wedding settings could not be saved." };
  }
}
