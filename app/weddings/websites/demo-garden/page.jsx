import DemoGardenInvitation from "./DemoGardenInvitation";
import { weddingShareTags } from "@/features/weddings/share-image";

const title = "Kabir & Aditi — Sample Wedding Invitation | EveryMoment";
const description = "A sample EveryMoment wedding website for Kabir & Aditi, a fictional couple.";
export const metadata = { title, description, ...weddingShareTags("sacred-garden", title, description) };

export default function WeddingWebsiteGardenDemoPage() {
  return <DemoGardenInvitation />;
}
