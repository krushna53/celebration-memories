import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { getClientUser } from "@/features/client-access/server";
import { readWeddingPreview } from "@/features/wedding-preview/model";
import { draftDigest, guidedCookie } from "@/features/weddings/guided-store";
import { SITE_URL } from "@/lib/constants";
import { sanitizeRsvpConfig } from "@/lib/rsvp-config";
import { slugify } from "@/lib/slug";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { scheduleSchema } from "@/lib/wedding-content";
import { getEventBySlug } from "@/services/events";

const draftSchema = z.object({
  fields: z.record(z.string().max(32), z.string().max(2000)),
  schedule: scheduleSchema,
  rsvpConfig: z.unknown().optional(),
});
const photoLimit = 3 * 1024 * 1024;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(SITE_URL).origin) return fail("Invalid request origin.", 403);
  if (Number(request.headers.get("content-length")) > photoLimit + 100_000) return fail("Choose an image under 3 MB.", 413);
  try {
    const form = await request.formData();
    const raw = form.get("draft");
    if (typeof raw !== "string" || raw.length > 65000) return fail("The draft is too large to save.");
    const parsed = draftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return fail("Check your invitation fields and ceremony schedule.");
    const schedule = JSON.stringify(parsed.data.schedule);
    if (schedule.length > 16000) return fail("Shorten the ceremony schedule before saving.");

    const sample = await getEventBySlug(PUNJABI_DEMO_SLUG);
    if (!sample) return fail("The invitation template is unavailable.", 503);
    const { preview, draft } = readWeddingPreview(sample, { ...parsed.data.fields, schedule });
    if (Object.entries(parsed.data.fields).some(([key, value]) => draft.fields[key] !== value.trim())) {
      return fail("One or more fields contain an invalid value. Review the wedding date, opening and design settings.");
    }
    if (!draft.fields.bride || !draft.fields.groom) return fail("Enter both names before saving.");

    const file = form.get("artwork");
    let image: Buffer | undefined;
    if (file instanceof File && file.size) {
      if (file.size > photoLimit || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return fail("Choose a JPG, PNG or WebP under 3 MB.");
      const source = sharp(await file.arrayBuffer(), { limitInputPixels: 24_000_000, failOn: "error" });
      if (!["jpeg", "png", "webp"].includes((await source.metadata()).format ?? "")) return fail("Choose a JPG, PNG or WebP image.");
      image = await source.rotate().resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
    }

    const jar = await cookies();
    const oldToken = jar.get(guidedCookie)?.value;
    const token = oldToken && /^[\w-]{43}$/.test(oldToken) ? oldToken : randomBytes(32).toString("base64url");
    const db = supabaseAdmin();
    const user = await getClientUser();
    const { data: existing, error: lookupError } = await db.from("events").select("id,owner_user_id,design_config")
      .eq("draft_token", draftDigest(token)).eq("guided_wedding", true).eq("status", "draft").maybeSingle();
    if (lookupError) throw lookupError;
    if (existing?.owner_user_id && existing.owner_user_id !== user?.id) return fail("Sign in to the account that owns this draft.", 403);
    if (existing?.owner_user_id) {
      // The couple may keep editing their own draft after signing in, until they have paid for it.
      const paid = await db.from("wedding_publication_orders").select("id").eq("event_id", existing.id)
        .eq("guided_review", true).in("status", ["paid", "review"]).limit(1);
      if (paid.error) throw paid.error;
      if (paid.data.length) return fail("This invitation is already paid for. Publish it from your account.", 409);
    }

    const id = existing?.id ?? crypto.randomUUID();
    const names = `${draft.fields.bride} & ${draft.fields.groom}`;
    const config: Record<string, string> = { ...preview.designConfig, guidedWedding: "true" };
    delete config.localPreviewArtwork;
    delete config.heroStoragePath;
    let path: string | undefined;
    const keptPath = !image && form.get("keepArtwork") === "true" ? existing?.design_config?.heroStoragePath : undefined;
    if (keptPath) config.heroStoragePath = keptPath;
    if (image) {
      path = `${id}/curated/guided-${crypto.randomUUID()}.webp`;
      const upload = await db.storage.from("gallery").upload(path, image, { contentType: "image/webp" });
      if (upload.error) throw upload.error;
      config.heroStoragePath = path;
    }
    const values = {
      honoree_name: names, event_title: `${names} Wedding`, hosted_by: draft.fields.heroIntro || "",
      venue_name: preview.venueName, venue_address: preview.venueAddress, maps_url: preview.mapsUrl, maps_embed_url: preview.mapsEmbedUrl,
      wish_message: preview.wishMessage, dress_code: preview.dressCode, additional_notes: preview.additionalNotes,
      start_at: preview.startAt, end_at: new Date(Date.parse(preview.startAt) + 4 * 3600000).toISOString(),
      design_config: config, rsvp_config: sanitizeRsvpConfig(parsed.data.rsvpConfig),
    };
    const saved = existing
      ? await (existing.owner_user_id ? db.from("events").update(values).eq("id", id).eq("owner_user_id", existing.owner_user_id)
        : db.from("events").update(values).eq("id", id).is("owner_user_id", null)).eq("status", "draft").select("id").maybeSingle()
      : await db.from("events").insert({
        ...values, id, slug: `${slugify(names).slice(0, 65).replace(/-+$/, "") || "wedding"}-${id.slice(0, 8)}`,
        draft_token: draftDigest(token), guided_wedding: true, status: "draft", page_status: "unpublished",
        category: "wedding", template_slug: "punjabi-wedding", timezone: sample.timezone, visibility: "private", public_rsvp_enabled: true,
      }).select("id").single();
    if (saved.error || !saved.data) {
      if (path) await db.storage.from("gallery").remove([path]);
      return fail("Your invitation could not be saved. Try again.", 409);
    }
    const oldPath = existing?.design_config?.heroStoragePath;
    if (oldPath && oldPath !== path && oldPath !== keptPath && oldPath.startsWith(`${id}/curated/guided-`)) await db.storage.from("gallery").remove([oldPath]);
    jar.set(guidedCookie, token, { httpOnly: true, sameSite: "lax", secure: new URL(SITE_URL).protocol === "https:", path: "/", maxAge: 604800 });
    return NextResponse.json({ next: "/account/weddings/resume" });
  } catch {
    return fail("Your invitation could not be saved. Try again.", 500);
  }
}
