"use server";

import { revalidatePath } from "next/cache";
import { applyDesign } from "@/features/sacred-garden/lib/apply-design";
import { editableGarden, startGardenDraft } from "@/features/sacred-garden/guided-store";
import { removeReplacedMedia } from "@/features/weddings/guided-values";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { notifyOwnersOfWeddingChange } from "@/services/admin-notifications";
import { getEventById } from "@/services/events";
import { createSignedDesignMediaUpload, UploadValidationError } from "@/services/uploads";

/**
 * Pay / Save draft on the wedding website maker. `weddingId` null: the draft this browser's cookie holds;
 * otherwise a signed-in couple's own website. Both are looked up again on every call (guided-store.ts).
 */
type Result<T> = { success: true; data: T } | { success: false; error: string };
type Upload = { bucket: string; path: string; uploadToken: string; contentType: string; ref: string };
const MAX_FILES = 40;

export async function startGardenDraftAction(): Promise<Result<null>> {
  try {
    const error = await startGardenDraft();
    return error ? { success: false, error } : { success: true, data: null };
  } catch {
    return { success: false, error: "Your website could not be saved. Try again." };
  }
}

/** A signed upload for one picture, video or music file of the website. */
export async function requestGardenUploadAction(weddingId: string | null, kind: "image" | "video" | "audio", contentType: string, fileSize: number): Promise<Result<Upload>> {
  try {
    if (!["image", "video", "audio"].includes(kind)) return { success: false, error: "Unsupported file." };
    const found = await editableGarden(weddingId);
    if (typeof found === "string") return { success: false, error: found };
    // Uploads that were never saved count too, so one website can't be used as free storage.
    const { data: files } = await supabaseAdmin().storage.from(kind === "audio" ? "audio" : "gallery").list(`${found.event.id}/design`, { limit: MAX_FILES });
    if ((files?.length ?? 0) >= MAX_FILES) return { success: false, error: "Too many files were uploaded for this website. Contact us for help." };
    const signed = await createSignedDesignMediaUpload({ eventId: found.event.id, kind, contentType, fileSize });
    return { success: true, data: { bucket: signed.bucket, path: signed.path, uploadToken: signed.token, contentType: signed.contentType, ref: `media:${signed.bucket}/${signed.path}` } };
  } catch (error) {
    return { success: false, error: error instanceof UploadValidationError ? error.message : "The file could not be uploaded. Try again." };
  }
}

export async function saveGardenAction(weddingId: string | null, form: unknown): Promise<Result<{ signedIn: boolean }>> {
  try {
    const found = await editableGarden(weddingId);
    if (typeof found === "string") return { success: false, error: found };
    const { event } = found;
    const problem = await applyDesign(event, form, "guided");
    if (problem) return { success: false, error: problem };
    const previous = event.designConfig ?? {}, now = (await getEventById(event.id))?.designConfig;
    if (now) {
      // files the couple replaced or removed, unless another field still shows them
      const used = new Set(Object.values(now));
      for (const value of new Set(Object.values(previous))) if (!used.has(value)) await removeReplacedMedia(event.id, value, undefined);
      // Both names changed on a live website: let the platform owner know (one fee, one wedding).
      if (found.live && previous.bride !== now.bride && previous.groom !== now.groom) {
        await supabaseAdmin().from("events").update({ wedding_names_changed_at: new Date().toISOString() }).eq("id", event.id);
        await notifyOwnersOfWeddingChange({ eventId: event.id, title: "Wedding couple renamed",
          body: `${previous.groom} & ${previous.bride} is now ${now.groom} & ${now.bride} (everymoment.in/events/${event.slug}).` }).catch(() => undefined);
      }
    }
    revalidatePath(`/events/${event.slug}`, "layout");
    revalidatePath(`/account/weddings/${event.id}`);
    return { success: true, data: { signedIn: found.signedIn } };
  } catch (error) {
    // cleanDesign and updateEvent explain what is wrong with a field
    return { success: false, error: error instanceof Error && !/^Failed to/.test(error.message) ? error.message : "Your website could not be saved. Try again." };
  }
}
