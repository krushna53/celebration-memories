import { WI } from "@/features/invite-studio/lib/routes.mjs";
import RoyalElephantInvitation from "@/features/wedding-showcase/RoyalElephantInvitation";
import { weddingDesignsHref } from "@/features/weddings/preview-catalog";
import { weddingShareTags } from "@/features/weddings/share-image";

const title = "Kaushik & Ankita — Royal Elephant Fold | Sample Wedding Website | EveryMoment";
const description = "A wine-red card with lotus sprigs and royal elephants: the fold opens onto a sunset mandap courtyard. A sample wedding website with fictional names.";
export const metadata = { title, description, ...weddingShareTags("royal-elephant", title, description) };

export default function RoyalElephantDemoPage() {
  return <RoyalElephantInvitation designsHref={weddingDesignsHref} createHref={`${WI}/websites/create`} />;
}
