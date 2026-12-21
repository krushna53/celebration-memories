import "server-only";
import sharp from "sharp";
import { z } from "zod";
import { readWeddingPreview, type PreviewDraft } from "@/features/wedding-preview/model";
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
  return { preview, draft, rsvpConfig: sanitizeRsvpConfig(parsed.data.rsvpConfig), image, keepArtwork: form.get("keepArtwork") === "true" };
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

/**
 * The events columns for a saved invitation. Uploads a new artwork (if any) under the event's folder;
 * returns the stored path so the caller can delete it if the database write fails.
 */
export async function weddingEventValues(id: string, input: WeddingDraftInput, previousArtwork: string | undefined) {
  const { preview, draft } = input;
  const names = `${draft.fields.bride} & ${draft.fields.groom}`;
  const config: Record<string, string> = { ...preview.designConfig, guidedWedding: "true" };
  delete config.localPreviewArtwork;
  delete config.heroStoragePath;
  const kept = !input.image && input.keepArtwork ? previousArtwork : undefined;
  if (kept) config.heroStoragePath = kept;
  let uploaded: string | undefined;
  if (input.image) {
    uploaded = await uploadWeddingPhoto(id, input.image);
    config.heroStoragePath = uploaded;
  }
  return {
    names,
    uploaded,
    artwork: config.heroStoragePath,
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
  if (previous && previous !== current && previous.startsWith(`${id}/curated/guided-`)) {
    await supabaseAdmin().storage.from("gallery").remove([previous]);
  }
}
