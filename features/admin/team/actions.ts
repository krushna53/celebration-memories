"use server";

import { revalidatePath } from "next/cache";

import { getCurrentAdmin, requireAdminForEvent } from "@/services/admin-auth";
import {
  addTeamMemberWithPassword,
  inviteTeamMemberByEmail,
  removeTeamMember,
  getTeamMembers,
  parseTeamRole,
  type TeamMember,
  type TeamRole,
} from "@/services/admin-team";

import { getEventAccess } from "@/services/event-access";
import { getEventById } from "@/services/events";
import { getGuidedWeddingInfo, notifyWeddingTeamAdded, teamAdderLabel, weddingTeamEmailFor, type WeddingTeamEmail } from "@/services/wedding-team";
import { sendTeamAccessGrantedNotification, sendWeddingTeamEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/constants";
import type { CurrentAdmin } from "@/services/admin-auth";
async function requireTeamProvisioning(eventId: string) {
  const admin = await getCurrentAdmin();
  if (admin?.role === "owner") {
    const event = await getEventAccess(eventId);
    // The platform account may set up an unowned event's team, or one it owns itself (Manage on All Events).
    if (!event || (event.owner_user_id && event.owner_user_id !== admin.id)) {
      throw new Error("Only the customer owner can change this event's team.");
    }
    return admin;
  }
  return requireAdminForEvent(eventId);
}
export type TeamActionResult =
  | { success: true; member?: TeamMember; existingAccount?: boolean; emailed?: boolean }
  | { success: false; error: string };

/** Weddings only (services/wedding-team.ts): the wedding's own team email, else null for the generic ones. */
function weddingEmailFor(eventId: string, addedBy: CurrentAdmin, name: string, email: string, role: TeamRole) {
  return weddingTeamEmailFor(eventId, { name, email, fullAccess: role === "client", addedBy: teamAdderLabel(addedBy) });
}

/** Lets an existing login know they can now open this event — never blocks the add if email isn't configured or fails. */
async function notifyExistingAccount(eventId: string, member: TeamMember | undefined, addedBy: CurrentAdmin, wedding: WeddingTeamEmail | null) {
  if (!member) return;
  if (wedding) {
    await sendWeddingTeamEmail({ ...wedding, kind: "existing", actionUrl: `${SITE_URL}/admin/login` });
    return;
  }
  try {
    const event = await getEventById(eventId);
    await sendTeamAccessGrantedNotification({
      to: member.email,
      name: member.name || member.email,
      eventName: event?.eventTitle || event?.honoreeName || "an event",
      addedBy: addedBy.name || addedBy.email || "Someone on the team",
      dashboardUrl: `${SITE_URL}/admin`,
    });
  } catch (err) {
    console.error("notifyExistingAccount failed:", err);
  }
}

/**
 * Available to the owner (any event) or the client who owns this
 * event (requireAdminForEvent enforces both) — this is the whole point
 * of the feature: a client no longer needs the owner to add someone
 * else to their own event's dashboard.
 */
export async function inviteTeamMemberAction(
  eventId: string,
  name: string,
  email: string,
  makeEventOwner = false,
  role: TeamRole = "client",
): Promise<TeamActionResult> {
  try {
    const admin = await requireTeamProvisioning(eventId);
    const teamRole = parseTeamRole(role);
    const wedding = await weddingEmailFor(eventId, admin, name, email, teamRole);
    // Anyone managing the event may add an existing login; only the platform owner may make it their primary event.
    const { existingAccount } = await inviteTeamMemberByEmail({
      eventId,
      name,
      email,
      canAddExistingAccounts: true,
      canMakeEventOwner: admin.role === "owner",
      makeEventOwner,
      role: teamRole,
      // A wedding's invite link goes in the wedding email (Supabase's own email if that can't be sent).
      sendInvite: wedding ? (actionUrl) => sendWeddingTeamEmail({ ...wedding, kind: "invite", actionUrl }) : undefined,
    });
    revalidatePath("/admin/team");
    revalidatePath("/admin/events");
    const member = (await getTeamMembers(eventId)).find((item) => item.email.toLowerCase() === email.trim().toLowerCase());
    if (existingAccount) await notifyExistingAccount(eventId, member, admin, wedding);
    await notifyWeddingTeamAdded(eventId, { by: admin, name, email, fullAccess: teamRole === "client" });
    return { success: true, member, existingAccount };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to send invite." };
  }
}

export async function addTeamMemberWithPasswordAction(
  eventId: string,
  name: string,
  email: string,
  password: string,
  makeEventOwner = false,
  role: TeamRole = "client",
): Promise<TeamActionResult> {
  try {
    const admin = await requireTeamProvisioning(eventId);
    const teamRole = parseTeamRole(role);
    const { existingAccount } = await addTeamMemberWithPassword({
      eventId,
      name,
      email,
      password,
      canAddExistingAccounts: true,
      canMakeEventOwner: admin.role === "owner",
      makeEventOwner,
      role: teamRole,
    });
    revalidatePath("/admin/team");
    revalidatePath("/admin/events");
    const member = (await getTeamMembers(eventId)).find((item) => item.email.toLowerCase() === email.trim().toLowerCase());
    const wedding = await weddingEmailFor(eventId, admin, name, email, teamRole);
    if (existingAccount) await notifyExistingAccount(eventId, member, admin, wedding);
    // A wedding's new member is told where to sign in. The password is never emailed — the person adding them shares it.
    const emailed = wedding && !existingAccount && member
      ? await sendWeddingTeamEmail({ ...wedding, kind: "password", actionUrl: `${SITE_URL}/admin/login` })
      : undefined;
    await notifyWeddingTeamAdded(eventId, { by: admin, name, email, fullAccess: teamRole === "client" });
    return { success: true, member, existingAccount, emailed };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to add team member." };
  }
}

export async function removeTeamMemberAction(eventId: string, adminId: string): Promise<TeamActionResult> {
  try {
    const admin = await requireAdminForEvent(eventId);
    if (adminId === admin.id) {
      return { success: false, error: "You can't remove your own access here — ask another team member, or the site owner." };
    }
    // A wedding bought from the designs belongs to the couple who paid for it; their team can't lock them out.
    if (admin.role !== "owner" && (await getGuidedWeddingInfo(eventId))?.ownerUserId === adminId) {
      return { success: false, error: "The couple who bought this wedding invitation can't be removed from its team." };
    }
    await removeTeamMember(eventId, adminId);
    revalidatePath("/admin/team");
    revalidatePath("/admin/events");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to remove team member." };
  }
}
