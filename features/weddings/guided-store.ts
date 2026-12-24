import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { getClientUser } from "@/features/client-access/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { editWindowState, getEditWindowSettings } from "@/services/event-edit-window";
import { mapEvent, type EventRow } from "@/services/events";
import { weddingIdPattern } from "@/services/wedding-publication-orders";
import { isWeddingTeamMember, weddingTeamEventIds } from "@/services/wedding-team";

export const guidedCookie = "em_guided_wedding";
/** The Sacred Garden website's own draft, so it never overwrites an invitation saved from the wedding editor. */
export const guidedGardenCookie = "em_guided_garden";
export const GARDEN_TEMPLATE = "sacred-garden";
export const draftDigest = (token: string) => "guided-" + createHash("sha256").update(token).digest("hex");

export async function claimGuidedWedding(cookie: string = guidedCookie) {
  const user = await getClientUser();
  const token = (await cookies()).get(cookie)?.value;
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

/**
 * The signed-in couple's most recent saved invitation, for when the draft cookie is gone (other device, already
 * published) — or the most recent wedding someone added this user to with full access (services/wedding-team.ts).
 */
export async function latestGuidedWedding(templateSlug?: string) {
  const user = await getClientUser();
  if (!user) return null;
  const teamIds = (await weddingTeamEventIds(user.id)).filter((id) => weddingIdPattern.test(id));
  let query = supabaseAdmin().from("events").select("id").eq("guided_wedding", true);
  if (templateSlug) query = query.eq("template_slug", templateSlug);
  const { data } = await query
    .or([`owner_user_id.eq.${user.id}`, ...(teamIds.length ? [`id.in.(${teamIds.join(",")})`] : [])].join(","))
    .order("created_at", { ascending: false }).limit(1).maybeSingle<{ id: string }>();
  return data?.id ?? null;
}

/** Whether the signed-in user has a wedding to open: their own, or a draft in this browser that /account/weddings/resume will claim. */
export async function hasGuidedWedding() {
  if (!(await getClientUser())) return false;
  if (await latestGuidedWedding()) return true;
  const store = await cookies();
  const tokens = [guidedCookie, guidedGardenCookie].map((name) => store.get(name)?.value ?? "").filter((token) => /^[\w-]{43}$/.test(token));
  if (!tokens.length) return false;
  const { data } = await supabaseAdmin().from("events").select("id").in("draft_token", tokens.map(draftDigest))
    .eq("guided_wedding", true).eq("status", "draft").is("owner_user_id", null).limit(1);
  return Boolean(data?.length);
}

export interface GuidedWeddingOrder { id: string; status: string; kind: "publish" | "edit"; design_slug: string }

/**
 * A wedding invitation the signed-in user may run: the couple who bought it, or anyone they added to its team
 * with full access — who then gets the same editor, preview, payments and admin as the couple.
 */
export async function getGuidedWedding(id: string) {
  const user = await getClientUser();
  if (!user || !weddingIdPattern.test(id)) return null;
  const db = supabaseAdmin();
  const result = await db.from("events").select("*").eq("id", id).eq("guided_wedding", true)
    .maybeSingle<EventRow & { wedding_tour_completed: boolean; status: "draft" | "active"; editable_until: string | null; owner_user_id: string | null }>();
  if (!result.data || result.error) return null;
  const buyer = result.data.owner_user_id === user.id;
  if (!buyer && !(await isWeddingTeamMember(user.id, id))) return null;
  // the wedding's own payments, whoever on its team made them
  const orders = await db.from("wedding_publication_orders").select("id,status,kind,design_slug")
    .eq("event_id", id).eq("guided_review", true).order("created_at", { ascending: false });
  if (orders.error) throw orders.error;
  const list = orders.data as GuidedWeddingOrder[];
  const published = result.data.status === "active";
  // A draft is always editable; a live invitation only while its edit window (or a free period) is open.
  const editWindow = published ? editWindowState(result.data.editable_until, await getEditWindowSettings()) : null;
  return {
    user, buyer, event: mapEvent(result.data), tourCompleted: result.data.wedding_tour_completed, orders: list, published,
    editableUntil: editWindow?.until ?? null,
    paidOrder: list.find((order) => order.kind === "publish" && order.status === "paid"),
    paid: list.some((order) => order.kind === "publish" && order.status === "paid"),
    canEdit: editWindow?.open ?? true,
  };
}
