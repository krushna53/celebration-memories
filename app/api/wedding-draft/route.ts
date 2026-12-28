import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { getClientUser } from "@/features/client-access/server";
import { draftDigest, guidedCookie } from "@/features/weddings/guided-store";
import { readWeddingDraftForm, removeReplacedArtwork, weddingEventValues, weddingPhotoLimit } from "@/features/weddings/guided-values";
import { SITE_URL } from "@/lib/constants";
import { isOwnOrigin } from "@/lib/request-origin";
import { slugify } from "@/lib/slug";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getEventBySlug } from "@/services/events";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Save the demo editor's work as the visitor's own private draft invitation (claimed when they sign in). */
export async function POST(request: Request) {
  if (!isOwnOrigin(request)) return fail("Invalid request origin.", 403);
  if (Number(request.headers.get("content-length")) > weddingPhotoLimit + 1_100_000) return fail("Choose an image under 3 MB.", 413);
  try {
    const sample = await getEventBySlug(PUNJABI_DEMO_SLUG);
    if (!sample) return fail("The invitation template is unavailable.", 503);
    const input = await readWeddingDraftForm(await request.formData(), sample, { fromDemo: true });
    if ("error" in input) return fail(input.error);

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
        .eq("guided_review", true).eq("kind", "publish").in("status", ["paid", "review"]).limit(1);
      if (paid.error) throw paid.error;
      if (paid.data.length) return fail("This invitation is already paid for. Edit and publish it from your account.", 409);
    }

    const id = existing?.id ?? crypto.randomUUID();
    const { names, values, uploaded, replaced } = await weddingEventValues(id, input, existing?.design_config as Record<string, string> | undefined);
    // Signed in: the draft is theirs straight away (what the resume page's claim would do), so "Save draft" keeps it in their account.
    const claim = user ? { owner_user_id: user.id } : {};
    const saved = existing
      ? await (existing.owner_user_id ? db.from("events").update(values).eq("id", id).eq("owner_user_id", existing.owner_user_id)
        : db.from("events").update({ ...values, ...claim }).eq("id", id).is("owner_user_id", null)).eq("status", "draft").select("id").maybeSingle()
      : await db.from("events").insert({
        ...values, ...claim, id, slug: `${slugify(names).slice(0, 65).replace(/-+$/, "") || "wedding"}-${id.slice(0, 8)}`,
        draft_token: draftDigest(token), guided_wedding: true, status: "draft", page_status: "unpublished",
        category: "wedding", template_slug: "punjabi-wedding", timezone: sample.timezone, visibility: "private", public_rsvp_enabled: true,
      }).select("id").single();
    if (saved.error || !saved.data) {
      if (uploaded.length) await db.storage.from("gallery").remove(uploaded);
      return fail("Your invitation could not be saved. Try again.", 409);
    }
    for (const [before, now] of replaced) await removeReplacedArtwork(id, before, now);
    jar.set(guidedCookie, token, { httpOnly: true, sameSite: "lax", secure: new URL(SITE_URL).protocol === "https:", path: "/", maxAge: 604800 });
    // "Save draft" (?then=edit) comes back to the editor after sign-in instead of the payment page.
    const thenEdit = new URL(request.url).searchParams.get("then") === "edit";
    return NextResponse.json({ next: thenEdit ? "/account/weddings/resume?then=edit" : "/account/weddings/resume", signedIn: Boolean(user) });
  } catch {
    return fail("Your invitation could not be saved. Try again.", 500);
  }
}
