import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { getClientUser } from "@/features/client-access/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { mapEvent, type EventRow } from "@/services/events";
import { weddingIdPattern } from "@/services/wedding-publication-orders";

export const guidedCookie = "em_guided_wedding";
export const draftDigest = (token: string) => "guided-" + createHash("sha256").update(token).digest("hex");

export async function claimGuidedWedding() {
  const user = await getClientUser();
  const token = (await cookies()).get(guidedCookie)?.value;
  if (!user || !token || !/^[\w-]{43}$/.test(token)) return null;
  const db = supabaseAdmin();
  const { data, error } = await db.from("events").update({ owner_user_id: user.id })
    .eq("draft_token", draftDigest(token)).eq("guided_wedding", true).eq("status", "draft").is("owner_user_id", null)
    .select("id").maybeSingle<{ id: string }>();
  if (error) throw error;
  if (data) return data.id;
  const existing = await db.from("events").select("id").eq("draft_token", draftDigest(token))
    .eq("guided_wedding", true).eq("owner_user_id", user.id).maybeSingle<{ id: string }>();
  return existing.data?.id ?? null;
}

/** The signed-in couple's most recent saved invitation, for when the draft cookie is gone (other device, already published). */
export async function latestGuidedWedding() {
  const user = await getClientUser();
  if (!user) return null;
  const { data } = await supabaseAdmin().from("events").select("id").eq("owner_user_id", user.id).eq("guided_wedding", true)
    .order("created_at", { ascending: false }).limit(1).maybeSingle<{ id: string }>();
  return data?.id ?? null;
}

export async function getGuidedWedding(id: string) {
  const user = await getClientUser();
  if (!user || !weddingIdPattern.test(id)) return null;
  const db = supabaseAdmin();
  const result = await db.from("events").select("*").eq("id", id).eq("owner_user_id", user.id)
    .eq("guided_wedding", true).maybeSingle<EventRow & { wedding_tour_completed: boolean; status: "draft" | "active" }>();
  if (!result.data || result.error) return null;
  const orders = await db.from("wedding_publication_orders").select("id,status")
    .eq("event_id", id).eq("user_id", user.id).eq("guided_review", true).order("created_at", { ascending: false });
  if (orders.error) throw orders.error;
  return { user, event: mapEvent(result.data), published: result.data.status === "active", tourCompleted: result.data.wedding_tour_completed,
    paid: orders.data.some((order) => order.status === "paid"), orders: orders.data };
}
