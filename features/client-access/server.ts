import "server-only";

import { createHash } from "node:crypto";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { mapEvent, type EventRow } from "@/services/events";

export const inviteCookie = "em_client_invite";
export const validToken = /^[A-Za-z0-9_-]{43}$/;
export const emailSchema = z.string().trim().toLowerCase().max(254).email();
export const idSchema = z.string().uuid();
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export const getClientUser = cache(async () => {
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  return user?.email && user.email_confirmed_at && !user.is_anonymous ? user : null;
});

export async function requireClientUser() {
  const user = await getClientUser();
  if (!user) redirect("/client-access");
  return user;
}

export async function listClientEvents(user: Awaited<ReturnType<typeof requireClientUser>>, eventId?: string) {
  const db = supabaseAdmin();
  let query = db.from("client_event_access").select("events!inner(*)")
    .eq("email", user.email!.toLowerCase()).eq("user_id", user.id)
    .not("accepted_at", "is", null).is("revoked_at", null).eq("events.status", "active");
  if (eventId) query = query.eq("event_id", eventId);
  const { data, error } = await query.returns<{ events: EventRow }[]>();
  if (error) throw new Error("Client events could not be loaded.");
  return (data ?? []).map(({ events }) => mapEvent(events));
}

export async function requireClientEvent(eventId: string) {
  const user = await requireClientUser();
  if (!idSchema.safeParse(eventId).success) notFound();
  const [event] = await listClientEvents(user, eventId);
  if (!event) notFound();
  return { user, event };
}

export async function canRequestClientCode(email: string, digest?: string) {
  let query = supabaseAdmin().from("client_event_access").select("id, events!inner(id)")
    .eq("email", email).is("revoked_at", null).eq("events.status", "active");
  query = digest
    ? query.eq("token_hash", digest).is("accepted_at", null).gt("expires_at", new Date().toISOString())
    : query.not("accepted_at", "is", null).not("user_id", "is", null);
  const { data, error } = await query.limit(1);
  return !error && !!data?.length;
}
