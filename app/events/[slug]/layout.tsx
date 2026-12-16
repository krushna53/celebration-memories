import { EventPageChrome } from "@/components/layout/platform-chrome";
import { protectTokenPage } from "@/services/event-page-access";
export const dynamic = "force-dynamic";
export default async function EventLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await protectTokenPage("events", "slug", slug, `/events/${encodeURIComponent(slug)}`);
  // Event pages (and their RSVP, gallery, memories… pages) show no site header or footer.
  return <EventPageChrome>{children}</EventPageChrome>;
}
