import { notFound } from "next/navigation";
import { PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE } from "@/features/client-access/wedding-fields";
import { weddingPreviewCatalog } from "@/features/weddings/preview-catalog";
import { readWeddingPreview } from "@/features/wedding-preview/model";
import { toEventDisplayData } from "@/lib/event-display";
import { getEventBySlug } from "@/services/events";
import PunjabiWedding from "@/templates/PunjabiWedding";

export const metadata = { title: "Wedding invitation preview", robots: { index: false, follow: false } };

export default async function WeddingDesign({ params }: { params: Promise<{ slug: string; design: string }> }) {
  const { slug, design } = await params;
  const variant = weddingPreviewCatalog.find((item) => item.slug === design);
  if (slug !== PUNJABI_DEMO_SLUG || !variant) notFound();
  const event = await getEventBySlug(slug);
  if (!event || event.pageStatus !== "published" || event.templateSlug !== PUNJABI_TEMPLATE) notFound();
  const { preview } = readWeddingPreview(event, { weddingTheme: variant.theme, openingStyle: variant.opening, coupleCaricature: "theme-default" });
  return <PunjabiWedding event={preview} displayData={toEventDisplayData(preview)} galleryPhotos={[]} milestones={[]} preview />;
}
