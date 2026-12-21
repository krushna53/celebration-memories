import "server-only";

import { SITE_URL } from "@/lib/constants";
import { sendWeddingTeamAddedNotice, sendWeddingTeamAdminNotification, type sendWeddingTeamEmail } from "@/lib/email";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getEventById } from "@/services/events";

/**
 * Wedding teams (weddings only). The couple who bought a wedding design (events.owner_user_id) can add
 * people from /admin/team; a member with full access (membership role "client") gets everything the couple
 * gets on that wedding — its editor, preview, payments and admin. Reviewers stay limited to RSVPs and memories.
 * Members are always added after publishing, since the couple only reaches /admin once the invitation is live.
 */

/** The weddings this signed-in user helps run with full access. */
export async function weddingTeamEventIds(userId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin().from("admin_event_memberships")
    .select("event_id").eq("admin_id", userId).eq("role", "client");
  if (error) throw error;
  return (data as { event_id: string }[]).map((row) => row.event_id);
}

export async function isWeddingTeamMember(userId: string, eventId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().from("admin_event_memberships")
    .select("event_id").eq("admin_id", userId).eq("event_id", eventId).eq("role", "client").maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

/** A wedding bought from the wedding designs (guided wedding): its id, buyer and title; null for any other event. */
export async function getGuidedWeddingInfo(eventId: string): Promise<{ id: string; ownerUserId: string | null; title: string } | null> {
  const { data, error } = await supabaseAdmin().from("events").select("id,owner_user_id,honoree_name,event_title")
    .eq("id", eventId).eq("guided_wedding", true)
    .maybeSingle<{ id: string; owner_user_id: string | null; honoree_name: string; event_title: string | null }>();
  if (error) throw error;
  return data ? { id: data.id, ownerUserId: data.owner_user_id, title: data.honoree_name || data.event_title || "your wedding" } : null;
}

export type WeddingTeamEmail = Omit<Parameters<typeof sendWeddingTeamEmail>[0], "kind" | "actionUrl">;

/**
 * Weddings only: the wedding's own team email for someone being added (every other event keeps the generic
 * emails, so this is null). Full access on a wedding bought from the designs links to the couple's own wedding
 * page, which a full-access member can use too. Never throws — an email problem must not block the add.
 */
export async function weddingTeamEmailFor(
  eventId: string,
  person: { name: string; email: string; fullAccess: boolean; addedBy: string },
): Promise<WeddingTeamEmail | null> {
  try {
    const event = await getEventById(eventId);
    if (event?.category !== "wedding") return null;
    const guided = person.fullAccess ? await getGuidedWeddingInfo(eventId) : null;
    return {
      to: person.email.trim().toLowerCase(),
      name: person.name.trim() || person.email.trim(),
      weddingName: event.honoreeName || event.eventTitle || "the wedding",
      addedBy: person.addedBy,
      fullAccess: person.fullAccess,
      weddingUrl: guided ? `${SITE_URL}/account/weddings/${guided.id}` : `${SITE_URL}/admin`,
    };
  } catch (err) {
    console.error("weddingTeamEmailFor failed:", err);
    return null;
  }
}

type TeamAdder = { id: string; role: string; name?: string | null; email?: string | null };

/**
 * After someone is added to a wedding bought from the designs, the people who didn't add them hear about it:
 * the couple, unless they added the person themselves, and EveryMoment, unless the platform owner did.
 * Never throws — the add has already happened, and an email problem must not turn it into an error.
 */
export async function notifyWeddingTeamAdded(
  eventId: string,
  added: { by: TeamAdder; name: string; email: string; fullAccess: boolean },
): Promise<void> {
  try {
    const wedding = await getGuidedWeddingInfo(eventId);
    if (!wedding) return;
    const memberEmail = added.email.trim().toLowerCase();
    const memberName = added.name.trim() || memberEmail;
    const byCouple = wedding.ownerUserId === added.by.id;
    await Promise.all([
      byCouple ? null : notifyCouple(wedding, { byLabel: teamAdderLabel(added.by), memberName, memberEmail, fullAccess: added.fullAccess }),
      added.by.role === "owner" ? null : sendWeddingTeamAdminNotification({
        weddingName: wedding.title,
        addedByName: added.by.name || added.by.email || "Someone",
        addedByEmail: added.by.email ?? null,
        memberName,
        memberEmail,
        fullAccess: added.fullAccess,
        byCouple,
      }),
    ]);
  } catch (err) {
    console.error("notifyWeddingTeamAdded failed:", err);
  }
}

async function notifyCouple(
  wedding: { id: string; ownerUserId: string | null; title: string },
  added: { byLabel: string; memberName: string; memberEmail: string; fullAccess: boolean },
) {
  if (!wedding.ownerUserId) return;
  const { data, error } = await supabaseAdmin().auth.admin.getUserById(wedding.ownerUserId);
  const coupleEmail = data.user?.email?.trim().toLowerCase();
  if (error || !coupleEmail || coupleEmail === added.memberEmail) return;
  await sendWeddingTeamAddedNotice({
    to: coupleEmail,
    weddingName: wedding.title,
    addedBy: added.byLabel,
    memberName: added.memberName,
    memberEmail: added.memberEmail,
    fullAccess: added.fullAccess,
    weddingUrl: `${SITE_URL}/account/weddings/${wedding.id}`,
  });
}

/** Who the team email says added them: the person by name, or EveryMoment itself when the platform owner did. */
export function teamAdderLabel(admin: { role: string; name?: string | null; email?: string | null }): string {
  return admin.role === "owner" ? "The EveryMoment team" : admin.name || admin.email || "The couple";
}
