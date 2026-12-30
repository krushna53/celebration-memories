import EventLayout from "@/app/events/[slug]/layout";
import EventPage, { generateMetadata as eventMetadata } from "@/app/events/[slug]/page";
import { EditOwnButton } from "@/features/weddings/edit-own-button";
import { weddingWebsiteEditHref } from "@/features/weddings/preview-catalog";

/** The Sacred Garden sample wedding, an event like any other, at an address of its own in the wedding section. */
const params = Promise.resolve({ slug: "demo-wedding-kabir-aditi" });

export const dynamic = "force-dynamic";
export const generateMetadata = () => eventMetadata({ params });

export default function SacredGardenSamplePage() {
  return <EventLayout params={params}><EventPage params={params} /><EditOwnButton href={weddingWebsiteEditHref("sacred-garden")} raised /></EventLayout>;
}
