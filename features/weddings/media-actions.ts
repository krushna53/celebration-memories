"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { isWeddingFileSlot, weddingFileSlots, type WeddingFileSlot } from "@/features/client-access/wedding-fields";
import { getClientUser } from "@/features/client-access/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createSignedDesignMediaUpload, UploadValidationError } from "@/services/uploads";
import { draftDigest, GARDEN_TEMPLATE, getGuidedWedding, guidedCookie } from "./guided-store";
import { removeReplacedMedia } from "./guided-values";

/**
 * The wedding editor's big files (closing video, own opening video, own music). The invitation is saved first,
 * then each file goes straight from the browser to Storage with a signed upload and is attached to the event.
 */
type Result<T> = { success: true; data: T } | { success: false; error: string };
/** Every slot the editor has (a photo per ceremony, the design's pictures…), and some to spare. */
const MAX_FILES = 60;
const noAccess = "Save your invitation first, then add the file again.";

/** The invitation being edited: the signed-in couple's own, or the unclaimed draft this browser's cookie holds. */
async function editableWedding(eventId: string | null) {
  if (eventId) {
    const found = await getGuidedWedding(eventId);
    return found?.canEdit && found.event.templateSlug !== GARDEN_TEMPLATE ? { id: found.event.id, slug: found.event.slug } : null;
  }
  const token = (await cookies()).get(guidedCookie)?.value;
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const { data, error } = await supabaseAdmin().from("events").select("id,slug,owner_user_id").eq("draft_token", draftDigest(token))
    .eq("guided_wedding", true).eq("status", "draft").maybeSingle<{ id: string; slug: string; owner_user_id: string | null }>();
  if (error || !data) return null;
  if (data.owner_user_id && data.owner_user_id !== (await getClientUser())?.id) return null;
  return { id: data.id, slug: data.slug };
}

export async function requestWeddingFileUpload(eventId: string | null, slot: WeddingFileSlot, contentType: string, size: number):
  Promise<Result<{ bucket: string; path: string; token: string; contentType: string }>> {
  try {
    if (!isWeddingFileSlot(slot)) return { success: false, error: "Unsupported file." };
    const wedding = await editableWedding(eventId);
    if (!wedding) return { success: false, error: noAccess };
    const { kind, maxMb } = weddingFileSlots[slot];
    if (!(size > 0) || size > maxMb * 1024 * 1024) return { success: false, error: `Choose a file under ${maxMb} MB.` };
    // Uploads nobody attached count too, so one invitation can't be used as free storage.
    const { data: files } = await supabaseAdmin().storage.from(kind === "audio" ? "audio" : "gallery").list(`${wedding.id}/design`, { limit: MAX_FILES });
    if ((files?.length ?? 0) >= MAX_FILES) return { success: false, error: "Too many files were uploaded for this invitation. Contact us for help." };
    return { success: true, data: await createSignedDesignMediaUpload({ eventId: wedding.id, kind, contentType, fileSize: size }) };
  } catch (error) {
    return { success: false, error: error instanceof UploadValidationError ? error.message : "The file could not be uploaded. Try again." };
  }
}

/** Shows the uploaded file on the invitation, after checking it is really there, in this event's folder and not too big. */
export async function attachWeddingFile(eventId: string | null, slot: WeddingFileSlot, path: string): Promise<Result<null>> {
  try {
    if (!isWeddingFileSlot(slot)) return { success: false, error: "Unsupported file." };
    const wedding = await editableWedding(eventId);
    if (!wedding) return { success: false, error: noAccess };
    const { kind, maxMb } = weddingFileSlots[slot];
    const folder = `${wedding.id}/design`, name = path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : "";
    if (!/^[\w-]+\.[a-z0-9]+$/.test(name)) return { success: false, error: "Unsupported file." };
    const db = supabaseAdmin(), bucket = kind === "audio" ? "audio" : "gallery";
    const { data: files } = await db.storage.from(bucket).list(folder, { search: name, limit: 1 });
    const file = files?.find((entry) => entry.name === name);
    if (!file) return { success: false, error: "The upload did not finish. Try again." };
    if (Number(file.metadata?.size) > maxMb * 1024 * 1024) {
      await db.storage.from(bucket).remove([path]);
      return { success: false, error: `Choose a file under ${maxMb} MB.` };
    }
    // Two tries: another save may land between reading and writing the settings.
    for (let attempt = 0; attempt < 2; attempt++) {
      const { data: event } = await db.from("events").select("design_config,updated_at").eq("id", wedding.id)
        .maybeSingle<{ design_config: Record<string, string> | null; updated_at: string }>();
      if (!event) break;
      const before = event.design_config?.[`${slot}Path`], ref = `media:${bucket}/${path}`;
      const saved = await db.from("events").update({ design_config: { ...event.design_config, [slot]: "on", [`${slot}Path`]: ref } })
        .eq("id", wedding.id).eq("guided_wedding", true).eq("updated_at", event.updated_at).select("id").maybeSingle();
      if (saved.error || !saved.data) continue;
      await removeReplacedMedia(wedding.id, before, ref);
      revalidatePath(`/events/${wedding.slug}`, "layout");
      return { success: true, data: null };
    }
    return { success: false, error: "The file could not be added. Try again." };
  } catch {
    return { success: false, error: "The file could not be added. Try again." };
  }
}
