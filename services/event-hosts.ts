import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Make a signed-in customer a client-role host of an event they own, so the EveryMoment admin
 * (/admin: guests, RSVPs, invites, memories…) works for it — the same rows the /start wizard writes
 * (features/start/actions/event.ts addDraftToAccount, app/auth/callback). The platform owner is never linked.
 */
export async function grantEventHost(user: { id: string; email?: string | null; name?: string | null }, eventId: string) {
  const db = supabaseAdmin();
  const { data: existing, error } = await db.from("admins").select("id, role").eq("id", user.id).maybeSingle<{ id: string; role: string }>();
  if (error) throw error;
  if (existing?.role === "owner") return;
  if (!existing) {
    const inserted = await db.from("admins").insert({
      id: user.id, email: user.email ?? "", name: user.name || user.email || "Host", role: "client", event_id: eventId,
    });
    if (inserted.error) throw inserted.error;
  }
  const linked = await db.from("admin_event_memberships")
    .upsert({ admin_id: user.id, event_id: eventId, role: "client" }, { onConflict: "admin_id,event_id" });
  if (linked.error) throw linked.error;
  await db.from("admins").update({ event_id: eventId }).eq("id", user.id).is("event_id", null);
}
