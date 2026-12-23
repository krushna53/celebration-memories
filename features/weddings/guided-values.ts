import "server-only";
import sharp from "sharp";
import { z } from "zod";
import { readWeddingPreview, type PreviewDraft } from "@/features/wedding-preview/model";
import { weddingMediaSlots, weddingPhotoSlots, type WeddingPhotoSlot } from "@/features/client-access/wedding-fields";
import { sanitizeRsvpConfig, type RsvpConfig } from "@/lib/rsvp-config";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { scheduleSchema } from "@/lib/wedding-content";
import type { EventRecord } from "@/types/event";

/**
 * Reading and storing a couple's wedding invitation from the editor's form — shared by the
 * pre-sign-in draft (app/api/wedding-draft) and the couple's own editor (saveGuidedWeddingEdits).
 */
const draftSchema = z.object({
  fields: z.record(z.string().max(32), z.string().max(2000)),
  schedule: scheduleSchema,
  rsvpConfig: z.unknown().optional(),
});
export const weddingPhotoLimit = 3 * 1024 * 1024;

/** Demo-couple details that would otherwise be published as theirs when left untouched. */
const demoOnlyFields = ["heroIntro", "brideParents", "groomParents", "coupleStory"] as const;

export interface WeddingDraftInput {
  preview: EventRecord;
  draft: PreviewDraft;
  rsvpConfig: RsvpConfig;
  image?: Buffer;
  keepArtwork: boolean;
  /** Newly picked venue / closing photos. */
  photos: Partial<Record<WeddingPhotoSlot, Buffer>>;
}

export async function readWeddingDraftForm(form: FormData, base: EventRecord, options: { fromDemo: boolean }): Promise<WeddingDraftInput | { error: string }> {
  const raw = form.get("draft");
  if (typeof raw !== "string" || raw.length > 65000) return { error: "The draft is too large to save." };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { error: "Check your invitation fields and ceremony schedule." };
  }
  const parsed = draftSchema.safeParse(json);
  if (!parsed.success) return { error: "Check your invitation fields and ceremony schedule." };
  const schedule = JSON.stringify(parsed.data.schedule);
  if (schedule.length > 16000) return { error: "Shorten the ceremony schedule before saving." };

  const fields = { ...parsed.data.fields };
  if (options.fromDemo) {
    const demo = readWeddingPreview(base, {}).draft.fields;
    for (const key of demoOnlyFields) if (fields[key]?.trim() === demo[key]) fields[key] = "";
    if (fields.hashtag?.trim() === demo.hashtag) {
      const word = (name = "") => name.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
      fields.hashtag = `#${word(fields.bride)}Weds${word(fields.groom)}`;
    }
  }
  const { preview, draft } = readWeddingPreview(base, { ...fields, schedule });
  if (Object.entries(fields).some(([key, value]) => draft.fields[key] !== value.trim())) {
    return { error: "One or more fields contain an invalid value. Review the wedding date, opening and design settings." };
  }
  if (!draft.fields.bride || !draft.fields.groom) return { error: "Enter both names before saving." };

  const file = form.get("artwork");
  let image: Buffer | undefined;
  if (file instanceof File && file.size) {
    const photo = await readWeddingPhoto(file);
    if ("error" in photo) return photo;
    image = photo.image;
  }
  const photos: WeddingDraftInput["photos"] = {};
  for (const slot of weddingPhotoSlots) {
    const picked = form.get(slot);
    if (!(picked instanceof File) || !picked.size || draft.fields[slot] !== "on") continue;
    const photo = await readWeddingPhoto(picked);
    if ("error" in photo) return photo;
    photos[slot] = photo.image;
  }
  return { preview, draft, photos, rsvpConfig: sanitizeRsvpConfig(parsed.data.rsvpConfig), image, keepArtwork: form.get("keepArtwork") === "true" };
}

/** A couple photo as it is stored: a real JPG, PNG or WebP under 3 MB, turned upright, at most 1800px, as WebP. */
export async function readWeddingPhoto(file: File): Promise<{ image: Buffer } | { error: string }> {
  if (file.size > weddingPhotoLimit || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return { error: "Choose a JPG, PNG or WebP under 3 MB." };
  const source = sharp(await file.arrayBuffer(), { limitInputPixels: 24_000_000, failOn: "error" });
  if (!["jpeg", "png", "webp"].includes((await source.metadata()).format ?? "")) return { error: "Choose a JPG, PNG or WebP image." };
  return { image: await source.rotate().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).webp().toBuffer() };
}

/** Stores a photo from readWeddingPhoto in the event's folder; removeReplacedArtwork can delete it once replaced. */
export async function uploadWeddingPhoto(id: string, image: Buffer): Promise<string> {
  const path = `${id}/curated/guided-${crypto.randomUUID()}.webp`;
  const upload = await supabaseAdmin().storage.from("gallery").upload(path, image, { contentType: "image/webp" });
  if (upload.error) throw upload.error;
  return path;
}

/** The same for a venue or closing photo, as the "media:" ref kept in design_config (services/media-access.ts opens those to guests). */
async function uploadDesignPhoto(id: string, image: Buffer): Promise<{ path: string; ref: string }> {
  const path = `${id}/design/${crypto.randomUUID()}.webp`;
  const upload = await supabaseAdmin().storage.from("gallery").upload(path, image, { contentType: "image/webp" });
  if (upload.error) throw upload.error;
  return { path, ref: `media:gallery/${path}` };
}

/** Deletes a file the couple replaced or removed (only this event's own editor uploads). */
export async function removeReplacedMedia(id: string, previous: string | undefined, current: string | undefined) {
  const match = previous && previous !== current ? /^media:(gallery|audio)\/(.+)$/.exec(previous) : null;
  if (match && match[2]!.startsWith(`${id}/design/`)) await supabaseAdmin().storage.from(match[1]!).remove([match[2]!]);
}

/**
 * The events columns for a saved invitation. Uploads a new artwork (if any) under the event's folder;
 * returns the stored paths: `uploaded` so the caller can delete them if the database write fails,
 * `replaced` (old → current pairs) for removeReplacedArtwork / removeReplacedMedia once it succeeds.
 */
export async function weddingEventValues(id: string, input: WeddingDraftInput, previous: Record<string, string> | null | undefined) {
  const previousArtwork = previous?.heroStoragePath;
  const { preview, draft } = input;
  const names = `${draft.fields.bride} & ${draft.fields.groom}`;
  const config: Record<string, string> = { ...preview.designConfig, guidedWedding: "true" };
  delete config.localPreviewArtwork;
  delete config.heroStoragePath;
  const kept = !input.image && input.keepArtwork ? previousArtwork : undefined;
  if (kept) config.heroStoragePath = kept;
  const uploaded: string[] = [];
  const replaced: [string | undefined, string | undefined][] = [];
  try {
    if (input.image) {
      config.heroStoragePath = await uploadWeddingPhoto(id, input.image);
      uploaded.push(config.heroStoragePath);
    }
    replaced.push([previousArtwork, config.heroStoragePath]);
    for (const slot of weddingMediaSlots) {
      const key = `${slot}Path`, before = previous?.[key], picked = slot in input.photos ? input.photos[slot as WeddingPhotoSlot] : undefined;
      delete config[`${slot}Local`];
      delete config[key];
      if (picked) {
        const { path, ref } = await uploadDesignPhoto(id, picked);
        config[key] = ref;
        uploaded.push(path);
      } else if (before && config[slot] === "on") config[key] = before;
      if (!config[key]) delete config[slot];
      replaced.push([before, config[key]]);
    }
  } catch (error) {
    if (uploaded.length) await supabaseAdmin().storage.from("gallery").remove(uploaded);
    throw error;
  }
  return {
    names,
    uploaded,
    replaced,
    values: {
      honoree_name: names, event_title: `${names} Wedding`, hosted_by: draft.fields.heroIntro || "",
      venue_name: preview.venueName, venue_address: preview.venueAddress, maps_url: preview.mapsUrl, maps_embed_url: preview.mapsEmbedUrl,
      wish_message: preview.wishMessage, dress_code: preview.dressCode, additional_notes: preview.additionalNotes,
      start_at: preview.startAt, end_at: new Date(Date.parse(preview.startAt) + 4 * 3600000).toISOString(),
      design_config: config, rsvp_config: input.rsvpConfig,
    },
  };
}

/** After a successful save: delete the artwork it replaced (only files this flow uploaded). */
export async function removeReplacedArtwork(id: string, previous: string | undefined, current: string | undefined) {
  if (previous?.startsWith("media:")) return removeReplacedMedia(id, previous, current);
  if (previous && previous !== current && previous.startsWith(`${id}/curated/guided-`)) {
    await supabaseAdmin().storage.from("gallery").remove([previous]);
  }
}
