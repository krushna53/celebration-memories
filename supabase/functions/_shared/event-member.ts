import { createClient } from "npm:@supabase/supabase-js@2";
export async function isEventClient(req: Request, eventId: string): Promise<boolean> {
  return (await eventClientId(req, eventId)) !== null;
}
/** The signed-in host's account id when they're on this event's team; null for everyone else. */
export async function eventClientId(req: Request, eventId: string): Promise<string | null> {
  const bearer = req.headers.get("authorization");
  if (!bearer?.startsWith("Bearer ")) return null;
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user }, error } = await db.auth.getUser(bearer.slice(7));
  if (error || !user) return null;
  const [{ data: admin }, { data: membership }] = await Promise.all([
    db.from("admins").select("role").eq("id", user.id).maybeSingle(),
    db.from("admin_event_memberships").select("role").eq("event_id", eventId).eq("admin_id", user.id).maybeSingle(),
  ]);
  return admin?.role !== "owner" && membership?.role === "client" ? user.id : null;
}
/**
 * Jobs started in the /start wizard, before the host has an account. The job
 * row (admin_id null) is only ever created by a Server Action that checked the
 * draft's secret token, so its unguessable id is the caller's proof; it stops
 * working once the event is claimed by an account.
 */
export async function isDraftJob(job: { event_id: string; admin_id: string | null }): Promise<boolean> {
  if (job.admin_id) return false;
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data } = await db.from("events").select("status").eq("id", job.event_id).maybeSingle();
  return data?.status === "draft";
}
