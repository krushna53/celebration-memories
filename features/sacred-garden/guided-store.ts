import "server-only";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getClientUser } from "@/features/client-access/server";
import { designFormFor, type Design } from "@/features/sacred-garden/lib/design";
import { draftDigest, GARDEN_TEMPLATE, getGuidedWedding, guidedGardenCookie } from "@/features/weddings/guided-store";
import { REF_COOKIE, SITE_URL } from "@/lib/constants";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { DEFAULT_EVENT_TIMEZONE } from "@/lib/timezone";
import { DRAFT_HONOREE_PLACEHOLDER } from "@/services/event-drafts";
import { getEventById } from "@/services/events";
import type { EventRecord } from "@/types/event";

/**
 * The website made on /weddings/websites/create and paid for on its own (₹499), like an invitation
 * from the wedding editor: a guided wedding draft held by this browser's cookie until the couple sign in.
 */
export type GardenDraft = { event: EventRecord; signedIn: boolean; live: boolean };
export const alreadyPaid = "This website is already paid for. Edit and publish it from your account.";

const tokenPattern = /^[\w-]{43}$/;

/** This browser's unpublished website draft: "other" when it belongs to another account. */
async function cookieDraft(): Promise<{ id: string; owner: string | null } | "other" | null> {
  const token = (await cookies()).get(guidedGardenCookie)?.value;
  if (!token || !tokenPattern.test(token)) return null;
  const { data, error } = await supabaseAdmin().from("events").select("id,owner_user_id").eq("draft_token", draftDigest(token))
    .eq("guided_wedding", true).eq("template_slug", GARDEN_TEMPLATE).eq("status", "draft").maybeSingle<{ id: string; owner_user_id: string | null }>();
  if (error) throw error;
  if (!data) return null;
  if (data.owner_user_id && data.owner_user_id !== (await getClientUser())?.id) return "other";
  return { id: data.id, owner: data.owner_user_id };
}

async function isPaid(eventId: string) {
  const { data, error } = await supabaseAdmin().from("wedding_publication_orders").select("id").eq("event_id", eventId)
    .eq("guided_review", true).eq("kind", "publish").in("status", ["paid", "review"]).limit(1);
  if (error) throw error;
  return data.length > 0;
}

/** The website being edited: a signed-in couple's own by id, else the draft this browser holds. */
export async function editableGarden(weddingId: string | null): Promise<GardenDraft | string> {
  if (weddingId) {
    const found = await getGuidedWedding(weddingId);
    if (!found || found.event.templateSlug !== GARDEN_TEMPLATE) return "Sign in to the account that owns this website.";
    if (!found.canEdit) return "The editing window has closed. Unlock editing from your account page.";
    return { event: found.event, signedIn: true, live: found.published };
  }
  const draft = await cookieDraft();
  if (draft === "other") return "Sign in to the account that owns this draft.";
  const event = draft && (await getEventById(draft.id));
  if (!draft || !event) return "Your draft could not be found. Save it again.";
  if (await isPaid(draft.id)) return alreadyPaid;
  return { event, signedIn: Boolean(draft.owner), live: false };
}

/** Finds or starts this browser's draft; a signed-in visitor owns it straight away. Returns an error message, or null. */
export async function startGardenDraft(): Promise<string | null> {
  const user = await getClientUser();
  const db = supabaseAdmin();
  const draft = await cookieDraft();
  if (draft === "other") return "Sign in to the account that owns this draft.";
  if (draft) {
    if (await isPaid(draft.id)) return alreadyPaid;
    if (user && !draft.owner) {
      const { error } = await db.from("events").update({ owner_user_id: user.id }).eq("id", draft.id).is("owner_user_id", null);
      if (error) throw error;
    }
    return null;
  }
  const jar = await cookies();
  // always a new token: an old one may belong to a website that is already published
  const token = randomBytes(32).toString("base64url");
  const id = crypto.randomUUID(), startAt = Date.now() + 30 * 86_400_000;
  const { error } = await db.from("events").insert({
    id, slug: `wedding-${id.slice(0, 13)}`, draft_token: draftDigest(token), guided_wedding: true, owner_user_id: user?.id ?? null,
    status: "draft", page_status: "unpublished", visibility: "private", public_rsvp_enabled: true,
    category: "wedding", template_slug: GARDEN_TEMPLATE, timezone: DEFAULT_EVENT_TIMEZONE,
    honoree_name: DRAFT_HONOREE_PLACEHOLDER, event_title: "Wedding", hosted_by: "",
    start_at: new Date(startAt).toISOString(), end_at: new Date(startAt + 5 * 3_600_000).toISOString(),
    referred_by_code: jar.get(REF_COOKIE)?.value || null,
  });
  if (error) throw error;
  jar.set(guidedGardenCookie, token, { httpOnly: true, sameSite: "lax", secure: new URL(SITE_URL).protocol === "https:", path: "/", maxAge: 604800 });
  return null;
}

/** A guided website's saved form. Its link is the couple's wish until they publish, then the real address. */
export function gardenForm(event: EventRecord, live: boolean): Design {
  return { ...designFormFor(event), slug: live ? event.slug : event.designConfig?.slug ?? "" };
}

/** What this browser saved earlier and hasn't paid for, so coming back doesn't start from the sample. */
export async function savedGardenForm(): Promise<Design | null> {
  try {
    const found = await editableGarden(null);
    return typeof found === "string" || !found.event.designConfig ? null : gardenForm(found.event, false);
  } catch {
    return null;
  }
}
