import "server-only";
import { requireAdminForOrganizerArea, type CurrentAdmin } from "@/services/admin-auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { EventUpdateInput } from "@/services/events";

/**
 * The editing window for events customers publish themselves (wizard events, guided weddings).
 * events.editable_until null = unlimited (events live before the window existed, platform-made events).
 * A global free period (event_edit_settings.free_from/free_until, India dates) opens editing for everyone.
 * The platform owner is never limited. See supabase/migrations/20261215120000_event_edit_window.sql.
 */
export interface EditWindowSettings { defaultDays: number; unlockDays: number; freeFrom: string | null; freeUntil: string | null }
export interface EditWindowState { open: boolean; until: string | null; kind: "unlimited" | "window" | "free" | "closed" }

const india = "+05:30";
export const startOfIndianDay = (date: string) => `${date}T00:00:00${india}`;
export const endOfIndianDay = (date: string) => `${date}T23:59:59.999${india}`;

export async function getEditWindowSettings(): Promise<EditWindowSettings> {
  const { data } = await supabaseAdmin().from("event_edit_settings").select("default_days,unlock_days,free_from,free_until").eq("id", true)
    .maybeSingle<{ default_days: number; unlock_days: number; free_from: string | null; free_until: string | null }>();
  return { defaultDays: data?.default_days ?? 7, unlockDays: data?.unlock_days ?? 7, freeFrom: data?.free_from ?? null, freeUntil: data?.free_until ?? null };
}

export async function saveEditWindowSettings(settings: EditWindowSettings) {
  const { error } = await supabaseAdmin().from("event_edit_settings").update({
    default_days: settings.defaultDays, unlock_days: settings.unlockDays, free_from: settings.freeFrom, free_until: settings.freeUntil,
    updated_at: new Date().toISOString(),
  }).eq("id", true);
  if (error) throw error;
}

export function editWindowState(editableUntil: string | null, settings: EditWindowSettings, now = Date.now()): EditWindowState {
  if (editableUntil === null) return { open: true, until: null, kind: "unlimited" };
  const windowEnd = Date.parse(editableUntil);
  const freeEnd = settings.freeFrom && settings.freeUntil && Date.parse(startOfIndianDay(settings.freeFrom)) <= now
    && Date.parse(endOfIndianDay(settings.freeUntil)) > now ? endOfIndianDay(settings.freeUntil) : null;
  if (windowEnd > now) {
    return { open: true, until: freeEnd && Date.parse(freeEnd) > windowEnd ? new Date(Date.parse(freeEnd)).toISOString() : editableUntil, kind: "window" };
  }
  if (freeEnd) return { open: true, until: new Date(Date.parse(freeEnd)).toISOString(), kind: "free" };
  return { open: false, until: editableUntil, kind: "closed" };
}

export async function getEventEditWindow(eventId: string): Promise<EditWindowState> {
  const [{ data }, settings] = await Promise.all([
    supabaseAdmin().from("events").select("editable_until").eq("id", eventId).maybeSingle<{ editable_until: string | null }>(),
    getEditWindowSettings(),
  ]);
  return editWindowState(data?.editable_until ?? null, settings);
}

export const lockedMessage = "Editing is frozen for this event. Unlock editing from the banner at the top of the admin.";

/** For admin pages that only edit page content (timeline, gallery): the usual area check, plus the editing window. */
export async function requireAdminForEditableArea(eventId: string, area: Parameters<typeof requireAdminForOrganizerArea>[1]): Promise<CurrentAdmin> {
  const admin = await requireAdminForOrganizerArea(eventId, area);
  if (admin.role !== "owner" && !(await getEventEditWindow(eventId)).open) throw new Error(lockedMessage);
  return admin;
}

/** Event Settings fields that make up the page itself; the rest (RSVP and memories switches, WhatsApp, reminders…) stay open. */
const contentKeys = [
  "slug", "category", "occasion", "honoreeName", "eventTitle", "hostedBy", "venueName", "venueAddress", "mapsUrl", "mapsEmbedUrl",
  "parkingInfo", "startAt", "endAt", "hasEndTime", "dressCode", "timezone", "shortDescription", "occasionDate", "templateSlug",
  "sectionConfig", "additionalNotes", "wishMessage", "customCss", "themeOverrides", "designConfig", "galleryChapterTitles",
] as const satisfies readonly (keyof EventUpdateInput)[];

/** Rejects an Event Settings save that changes page content while editing is frozen. Unchanged values pass (the form sends every field). */
export async function contentChangeBlocked(admin: CurrentAdmin, eventId: string, input: EventUpdateInput, current: Partial<Record<keyof EventUpdateInput, unknown>> | null) {
  if (admin.role === "owner" || (await getEventEditWindow(eventId)).open) return null;
  const changed = contentKeys.some((key) => input[key] !== undefined && comparable(key, input[key]) !== comparable(key, current?.[key]));
  return changed ? lockedMessage : null;
}

/** Same value, however the form or the database spells it: "" and null alike, one instant in any ISO format. */
function comparable(key: string, value: unknown) {
  if (value === undefined || value === null || value === "") return "null";
  if ((key === "startAt" || key === "endAt") && typeof value === "string") return String(Date.parse(value));
  return JSON.stringify(value);
}

/** Customer events with an editing window, as the platform owner manages them at /admin/editing. */
export interface EditWindowEvent {
  id: string; title: string; slug: string; status: "draft" | "active"; guidedWedding: boolean; paidWedding: boolean;
  /** A Sacred Garden website sold on its own: its price includes wax seals. */
  website: boolean;
  hostEmail: string | null; editableUntil: string | null; namesChangedAt: string | null; timezone: string;
}

export async function listEditWindowEvents(): Promise<EditWindowEvent[]> {
  const db = supabaseAdmin();
  const { data, error } = await db.from("events")
    .select("id,honoree_name,event_title,slug,status,template_slug,guided_wedding,owner_user_id,editable_until,wedding_names_changed_at,timezone,created_at")
    .or("editable_until.not.is.null,and(guided_wedding.eq.true,owner_user_id.not.is.null)")
    .order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  const ids = data.map((row) => row.id as string);
  if (!ids.length) return [];
  const [paid, hosts] = await Promise.all([
    db.from("wedding_publication_orders").select("event_id").in("event_id", ids).eq("kind", "publish").eq("status", "paid"),
    db.from("admin_event_memberships").select("event_id, admins!inner(email)").in("event_id", ids).eq("role", "client"),
  ]);
  if (paid.error) throw paid.error;
  if (hosts.error) throw hosts.error;
  const paidIds = new Set(paid.data.map((row) => row.event_id));
  const hostEmail = new Map<string, string>();
  for (const row of hosts.data as unknown as { event_id: string; admins: { email: string } }[]) {
    if (!hostEmail.has(row.event_id)) hostEmail.set(row.event_id, row.admins.email);
  }
  // Unpublished guided weddings have no host row yet: their account email is the owner's.
  await Promise.all(data.filter((row) => !hostEmail.has(row.id) && row.owner_user_id).map(async (row) => {
    const { data: owner } = await db.auth.admin.getUserById(row.owner_user_id);
    if (owner.user?.email) hostEmail.set(row.id, owner.user.email);
  }));
  return data.map((row) => ({
    id: row.id, title: row.event_title || row.honoree_name, slug: row.slug, status: row.status, guidedWedding: row.guided_wedding,
    website: row.guided_wedding && row.template_slug === "sacred-garden",
    paidWedding: paidIds.has(row.id), hostEmail: hostEmail.get(row.id) ?? null, editableUntil: row.editable_until,
    namesChangedAt: row.wedding_names_changed_at, timezone: row.timezone,
  }));
}

async function setEditableUntil(eventId: string, until: string) {
  const { data, error } = await supabaseAdmin().from("events").update({ editable_until: until })
    .eq("id", eventId).eq("status", "active").not("editable_until", "is", null).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Only live events with an editing window can be changed.");
}

/** More editing days, from now or on top of a window that is still open. */
export async function extendEventEditing(eventId: string, days: number) {
  const { data } = await supabaseAdmin().from("events").select("editable_until").eq("id", eventId).maybeSingle<{ editable_until: string | null }>();
  const from = Math.max(Date.now(), data?.editable_until ? Date.parse(data.editable_until) : 0);
  await setEditableUntil(eventId, new Date(from + days * 86_400_000).toISOString());
}

/** Free editing until the end of that day (India time). */
export async function setEventFreeUntil(eventId: string, date: string) {
  await setEditableUntil(eventId, new Date(Date.parse(endOfIndianDay(date))).toISOString());
}

export async function freezeEventEditing(eventId: string) {
  await setEditableUntil(eventId, new Date().toISOString());
}

export async function clearWeddingNameChange(eventId: string) {
  const { error } = await supabaseAdmin().from("events").update({ wedding_names_changed_at: null }).eq("id", eventId);
  if (error) throw error;
}
