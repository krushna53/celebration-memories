import DemoCardInvitation from "./DemoCardInvitation";
import { weddingShareTags } from "@/features/weddings/share-image";

const title = "Nikhil & Rhea — Card Style Wedding Website Demo | EveryMoment";
const description = "A card-style EveryMoment wedding website with a curtain-opening intro, save the date, countdown, events, venue map, gallery and RSVP.";
export const metadata = { title, description, ...weddingShareTags("curtain-card", title, description) };

export default function WeddingWebsiteCardDemoPage() {
  return <DemoCardInvitation />;
}
