import Link from "next/link";
import { requireClientEvent } from "@/features/client-access/server";
import { EventLandingPage } from "@/features/event-landing/event-landing-page";

export default async function ClientEventPreview({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requireClientEvent(eventId);
  return (
    <>
      <div className="relative z-50 flex flex-wrap justify-center gap-4 bg-navy-950 px-4 py-3 text-sm text-white">
        <span>Client preview · {event.pageStatus}</span>
        <Link className="underline" href={`/client-dashboard/events/${event.id}/edit`}>Back to editor</Link>
      </div>
      <EventLandingPage event={event} />
    </>
  );
}
