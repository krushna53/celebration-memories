import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { AdminWeddingAudio } from "@/features/client-access/admin-wedding-audio";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { ClientAccessAdminPanel } from "@/features/client-access/admin-panel";
import { idSchema } from "@/features/client-access/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getCurrentAdmin } from "@/services/admin-auth";

export default async function AdminClientAccessPage({ params }: { params: Promise<{ eventId: string }> }) {
  if ((await getCurrentAdmin())?.role !== "owner") redirect("/admin");
  const { eventId } = await params;
  if (!idSchema.safeParse(eventId).success) notFound();

  const db = supabaseAdmin();
  const [event, invitations, activity] = await Promise.all([
    db.from("events").select("event_title, timezone, slug, design_config").eq("id", eventId).eq("status", "active").maybeSingle(),
    db.from("client_event_access").select("id,email,expires_at,accepted_at,revoked_at").eq("event_id", eventId).order("issued_at", { ascending: false }),
    db.from("client_event_activity").select("id,access_id,action,created_at").eq("event_id", eventId).order("created_at", { ascending: false }).limit(50),
  ]);
  if (event.error || invitations.error || activity.error) throw new Error("Client access could not be loaded.");
  if (!event.data) notFound();

  const format = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: event.data.timezone || "Asia/Kolkata" });
  const emails = new Map(invitations.data.map((row) => [row.id, row.email]));
  const now = Date.now();

  return (
    <main className="mx-auto max-w-3xl space-y-5 text-navy-950">
      <Link href="/admin/events" className="text-sm underline">All Events</Link>
      <h1 className="font-display text-3xl">Client Event Access</h1>
      <p>{event.data.event_title}</p>
      {event.data.slug === PUNJABI_DEMO_SLUG && (
        <AdminWeddingAudio eventId={eventId} initialAudio={event.data.design_config?.invitationAudio ?? ""} />
      )}
      <ClientAccessAdminPanel eventId={eventId}
        invites={invitations.data.map((row) => ({
          id: row.id, email: row.email, expires: format.format(new Date(row.expires_at)),
          status: row.revoked_at ? "Revoked" : row.accepted_at ? "Accepted" : Date.parse(row.expires_at) <= now ? "Expired" : "Pending",
        }))}
        activity={activity.data.map((row) => ({
          id: row.id, email: emails.get(row.access_id) ?? "", action: row.action,
          date: format.format(new Date(row.created_at)),
        }))}
      />
    </main>
  );
}
