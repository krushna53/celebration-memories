import Link from "next/link";
import { notFound } from "next/navigation";
import { PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE } from "@/features/client-access/wedding-fields";
import WeddingShell from "@/features/invite-studio/components/WeddingShell";
import { ContinueWithWebsite } from "@/features/sacred-garden/continue-with-website";
import { savedGardenForm } from "@/features/sacred-garden/guided-store";
import { sampleFor } from "@/features/sacred-garden/lib/invitation-form";
import { designFromLink } from "@/features/sacred-garden/lib/website-designs";
import { readWeddingPreview } from "@/features/wedding-preview/model";
import { ContinueWithDesign } from "@/features/weddings/continue-with-design";
import { weddingDesignEditHref, weddingDesignsHref, weddingPreviewCatalog, weddingWebsiteCatalog, weddingWebsiteEditHref } from "@/features/weddings/preview-catalog";
import { weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";
import { getEventBySlug } from "@/services/events";

export const metadata = { title: "Wedding invitation checkout", robots: { index: false, follow: false } };

/** A design card's "Pay": saves the couple's invitation in this design, then sign-in and payment follow on their account page. */
export default async function WeddingDesignCheckout({ params }: { params: Promise<{ design: string }> }) {
  const { design } = await params;
  const website = weddingWebsiteCatalog.find((item) => item.slug === design);
  if (website) {
    const showcase = designFromLink(website.slug) ?? "";
    const form = { ...((await savedGardenForm()) ?? sampleFor(showcase)), showcase } as Record<string, string>;
    return <Checkout slug={website.slug} label={website.label} editHref={weddingWebsiteEditHref(website.slug)}><ContinueWithWebsite form={form} /></Checkout>;
  }
  const variant = weddingPreviewCatalog.find((item) => item.slug === design);
  if (!variant) notFound();
  const event = await getEventBySlug(PUNJABI_DEMO_SLUG);
  if (!event || event.pageStatus !== "published" || event.templateSlug !== PUNJABI_TEMPLATE) notFound();
  const selection = { weddingTheme: variant.theme, openingStyle: variant.opening, coupleCaricature: "theme-default" };
  const { draft } = readWeddingPreview(event, selection);

  return <Checkout slug={variant.slug} label={variant.label} editHref={weddingDesignEditHref(variant)}><ContinueWithDesign fallback={draft} design={selection} /></Checkout>;
}

function Checkout({ slug, label, editHref, children }: { slug: string; label: string; editHref: string; children: React.ReactNode }) {
  return (
    <WeddingShell active={weddingDesignsHref} contactBand={false}>
      <div className="bg-[#fff8ea] px-4 pb-16 pt-12 text-stone-900">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#b38a4966] bg-white p-6 sm:p-9">
          <Link href={weddingDesignsHref} className="text-sm text-[#70252b] underline">Back to Wedding Designs</Link>
          <h1 className="mt-4 font-display text-3xl sm:text-4xl">{label}</h1>
          <p className="mt-2 text-lg font-semibold">{weddingPublicationPriceLabelFor(slug)} <span className="text-sm font-normal">one-time publication fee</span></p>
          {children}
          <Link href={editHref} className="mt-6 inline-block text-sm text-[#70252b] underline">Edit design first</Link>
        </div>
      </div>
    </WeddingShell>
  );
}
