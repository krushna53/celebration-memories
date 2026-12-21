import { notFound } from "next/navigation";
import { getGuidedWedding } from "@/features/weddings/guided-store";
import { toEventDisplayData } from "@/lib/event-display";
import PunjabiWedding from "@/templates/PunjabiWedding";

export const metadata = { title: "Your wedding invitation preview", robots: { index: false, follow: false } };

/** The couple's own saved invitation, before it is published. */
export default async function GuidedWeddingPreview({ params }: { params: Promise<{ id: string }> }) {
  const found = await getGuidedWedding((await params).id);
  if (!found) notFound();
  return <PunjabiWedding event={found.event} displayData={toEventDisplayData(found.event)} galleryPhotos={[]} milestones={[]} preview />;
}
