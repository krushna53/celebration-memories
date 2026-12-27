import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EventLandingPage } from "@/features/event-landing/event-landing-page";
import { EventUnpublishedScreen } from "@/features/event-landing/event-unpublished-screen";
import { getEventBySlug } from "@/services/events";
import { buildEventMetadata, resolveEventCoverImage } from "@/lib/event-metadata";
import { buildEventJsonLd, JsonLd } from "@/lib/structured-data";
import type { EventRecord } from "@/types/event";

/**
 * Generic public event page — the same "mini-site" experience as the
 * homepage (Hero → Memory Wall), but resolved by slug so any event in
 * the platform gets its own shareable URL. Works for both public and
 * private events: `visibility` only controls whether an event shows up
 * in the /events directory, not whether the page itself is reachable —
 * same trust model as a per-guest invite link.
 */
export const dynamic = "force-dynamic";

interface PublicEventPageProps {
  params: Promise<{ slug: string }>;
}

const loadEvent = cache(async (slug: string): Promise<EventRecord | null> => {
  try {
    return await getEventBySlug(slug, { remember: true });
  } catch (err) {
    console.error("PublicEventPage failed to load event:", err);
    return null;
  }
});

export async function generateMetadata({ params }: PublicEventPageProps): Promise<Metadata> {
  const { slug } = await params;
  const event = await loadEvent(slug);
  const metadata = await buildEventMetadata(event);
  if (slug !== PUNJABI_DEMO_SLUG || !event?.shortDescription) return metadata;
  return {
    ...metadata,
    description: event.shortDescription,
    openGraph: { ...metadata.openGraph, description: event.shortDescription },
    twitter: { ...metadata.twitter, description: event.shortDescription },
  };
}

export default async function PublicEventPage({ params }: PublicEventPageProps) {
  const { slug } = await params;
  const event = await loadEvent(slug);

  if (!event) {
    notFound();
  }

  if (event.pageStatus === "unpublished") {
    return <EventUnpublishedScreen eventTitle={event.eventTitle} />;
  }

  return (
    <>
      {/* No schema.org Event while the date is still being voted on (its startDate would be a placeholder), nor for
          samples and biographies: search engines list these as events people can really attend. */}
      {event.datePollOpen || event.category === "biography" || event.slug.startsWith("demo-") || event.slug === PUNJABI_DEMO_SLUG ? null : <EventJsonLd event={event} />}
      <EventLandingPage event={event} />
    </>
  );
}

/** Its own component so the cover photo lookup runs alongside the page's, not before it. */
async function EventJsonLd({ event }: { event: EventRecord }) {
  return <JsonLd data={buildEventJsonLd(event, await resolveEventCoverImage(event))} />;
}
