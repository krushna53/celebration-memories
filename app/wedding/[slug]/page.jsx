import { weddingShareTags } from "@/features/weddings/share-image";
import PublishedSite from "./PublishedSite";

const title = "Wedding Invitation | EveryMoment", description = "You're invited — open the envelope to see the wedding details.";

export const metadata = {
  title, description,
  ...weddingShareTags("sacred-garden", title, description),
  // a real couple's names, dates and venue: shared by link, never in search
  robots: { index: false, follow: false },
};

/** A published Sacred Garden wedding website, at /wedding/<slug> (the slug is read in the browser). */
export default function PublishedSitePage() {
  return <PublishedSite />;
}
