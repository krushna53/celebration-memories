"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { SITE_URL } from "@/lib/constants";
import { sendClientEventInvitation } from "@/lib/email";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getEventById } from "@/services/events";
import { emailSchema, idSchema, tokenHash } from "./server";

export interface InvitationResult {
  message?: string;
  url?: string;
}

export async function manageClientInvitation(eventId: string, _: InvitationResult, form: FormData): Promise<InvitationResult> {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner" || !idSchema.safeParse(eventId).success) {
    return { message: "You don’t have permission to manage these invitations." };
  }
  const db = supabaseAdmin();
  const path = `/admin/events/${eventId}/client-access`;
  const intent = form.get("intent");

  if (intent === "revoke") {
    const access = idSchema.safeParse(form.get("accessId"));
    if (!access.success) return { message: "Invalid invitation." };
    const { data, error } = await db.rpc("revoke_client_event_access", {
      target_event: eventId, target_access: access.data, actor: admin.id,
    });
    if (error || !data) return { message: "This invitation could not be revoked." };
    revalidatePath(path);
    return { message: "Client access revoked." };
  }

  if (intent !== "invite" && intent !== "resend") return { message: "Invalid invitation action." };
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { message: "Enter a valid client email address." };
  const event = await getEventById(eventId);
  if (!event) return { message: "Event unavailable." };
  const token = randomBytes(32).toString("base64url");
  const { error, data } = await db.rpc("issue_client_event_access", {
    target_event: eventId, target_email: email.data, digest: tokenHash(token),
    actor: admin.id, is_resend: intent === "resend",
  });
  if (error) return { message: "The invitation could not be created. Try again." };
  if (!data) return { message: "Check the invitation status. Pending or expired invitations can be resent." };

  const inviteUrl = new URL("/client-access/invite", SITE_URL);
  inviteUrl.searchParams.set("token", token);
  const url = inviteUrl.toString();
  const sent = await sendClientEventInvitation(email.data, event.eventTitle, url);
  revalidatePath(path);
  return {
    url,
    message: sent ? "Invitation emailed. The link is valid for 24 hours."
      : "The invitation is ready. Email delivery could not be confirmed. Copy the link or share it in WhatsApp.",
  };
}
