import { WI } from "@/features/invite-studio/lib/routes.mjs";
import RoyalElephantInvitation from "@/features/wedding-showcase/RoyalElephantInvitation";
import { weddingDesignsHref } from "@/features/weddings/preview-catalog";

export const metadata = {
  title: "Kaushik & Ankita — Royal Elephant Fold | Sample Wedding Website | EveryMoment",
  description:
    "A wine-red card with lotus sprigs and royal elephants: the fold opens onto a sunset mandap courtyard. A sample wedding website with fictional names.",
};

export default function RoyalElephantDemoPage() {
  return <RoyalElephantInvitation designsHref={weddingDesignsHref} createHref={`${WI}/websites/create`} />;
}
