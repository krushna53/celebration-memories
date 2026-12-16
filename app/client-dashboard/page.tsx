import Image from "next/image";
import Link from "next/link";
import { clientSignOut } from "@/features/client-access/auth-actions";
import { listClientEvents, requireClientUser } from "@/features/client-access/server";
import { SITE_URL } from "@/lib/constants";
import { resolveEventCoverImage } from "@/lib/event-metadata";
import { getTemplateSummaryBySlug } from "@/lib/template-catalog";

export default async function ClientDashboardPage() {
  const user = await requireClientUser();
  const events = await listClientEvents(user);

  return (
    <main className="mx-auto max-w-5xl px-5 py-12 text-navy-950">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-4xl">My events</h1>
        <form action={clientSignOut}><button className="rounded-lg border px-4 py-2 text-sm">Sign out</button></form>
      </div>
      {events.length === 0 && <p>There are no events assigned to {user.email}. Ask your event administrator for an invitation.</p>}
      <div className="grid gap-5 sm:grid-cols-2">
        {await Promise.all(events.map(async (event) => {
          const image = await resolveEventCoverImage(event) ?? getTemplateSummaryBySlug(event.templateSlug).thumbnail;
          const publicPath = `/events/${event.slug}`;
          const portalPath = `/client-dashboard/events/${event.id}`;
          const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: event.timezone }).format(new Date(event.updatedAt));
          return (
            <article key={event.id} className="overflow-hidden rounded-xl border border-stone-200">
              <div className="relative aspect-[2/1] bg-stone-100">
                <Image src={image} unoptimized alt="" fill className="object-cover" />
              </div>
              <div className="grid gap-3 p-4">
                <h2 className="font-display text-2xl">{event.eventTitle || event.honoreeName}</h2>
                <p className="text-sm capitalize">{event.pageStatus} · Updated {date}</p>
                <Link href={publicPath} className="break-all text-sm underline">{new URL(publicPath, SITE_URL).href}</Link>
                <div className="flex flex-wrap gap-3">
                  <Link href={`${portalPath}/edit`} className="rounded-lg bg-navy-950 px-4 py-2 text-sm text-white">Edit Event</Link>
                  <Link href={`${portalPath}/preview`} className="rounded-lg border px-4 py-2 text-sm">Preview Event</Link>
                </div>
              </div>
            </article>
          );
        }))}
      </div>
    </main>
  );
}
