import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE } from "@/features/client-access/wedding-fields";
import { EditOwnButton } from "@/features/weddings/edit-own-button";
import { weddingDesignEditHref, weddingPreviewCatalog, weddingWebsiteCatalog } from "@/features/weddings/preview-catalog";
import { applyWeddingPreviewSample, weddingPreviewSample } from "@/features/weddings/preview-samples";
import { weddingShareTags } from "@/features/weddings/share-image";
import { readWeddingPreview } from "@/features/wedding-preview/model";
import { toEventDisplayData } from "@/lib/event-display";
import { getEventBySlug } from "@/services/events";
import PunjabiWedding from "@/templates/PunjabiWedding";

export async function generateMetadata({ params }: { params: Promise<{ design: string }> }): Promise<Metadata> {
  const { design } = await params;
  const label = weddingPreviewCatalog.find((item) => item.slug === design)?.label;
  const title = label ? `${label}: wedding invitation | EveryMoment` : "Wedding invitation preview";
  return { title, robots: { index: false, follow: false }, ...(label ? weddingShareTags(design, title, "Open the invitation to see the ceremonies, the venue and the story.") : {}) };
}

export default async function WeddingDesign({ params }: { params: Promise<{ design: string }> }) {
  const { design } = await params;
  const website = weddingWebsiteCatalog.find((item) => item.slug === design);
  if (website) redirect(website.href);
  const variant = weddingPreviewCatalog.find((item) => item.slug === design);
  if (!variant) notFound();
  const event = await getEventBySlug(PUNJABI_DEMO_SLUG);
  if (!event || event.pageStatus !== "published" || event.templateSlug !== PUNJABI_TEMPLATE) notFound();
  const { preview: base } = readWeddingPreview(event, { ...weddingPreviewSample(variant.slug), weddingTheme: variant.theme, openingStyle: variant.opening, coupleCaricature: "theme-default" });
  const preview = applyWeddingPreviewSample(variant.slug, base);
  return <>
    <PunjabiWedding event={preview} displayData={toEventDisplayData(preview)} galleryPhotos={[]} milestones={[]} preview />
    <EditOwnButton href={weddingDesignEditHref(variant)} />
  </>;
}
