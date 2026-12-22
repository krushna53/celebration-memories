import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/layout/site-shell";
import { PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE } from "@/features/client-access/wedding-fields";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { readWeddingPreview } from "@/features/wedding-preview/model";
import { ContinueWithDesign } from "@/features/weddings/continue-with-design";
import { weddingDesignEditHref, weddingDesignsHref, weddingPreviewCatalog } from "@/features/weddings/preview-catalog";
import { SITE_NAME } from "@/lib/constants";
import { weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";
import { getEventBySlug } from "@/services/events";

export const metadata = { title: "Wedding invitation checkout", robots: { index: false, follow: false } };

/** A design card's "Pay": saves the couple's invitation in this design, then sign-in and payment follow on their account page. */
export default async function WeddingDesignCheckout({ params }: { params: Promise<{ design: string }> }) {
  const { design } = await params;
  const variant = weddingPreviewCatalog.find((item) => item.slug === design);
  if (!variant) notFound();
  const event = await getEventBySlug(PUNJABI_DEMO_SLUG);
  if (!event || event.pageStatus !== "published" || event.templateSlug !== PUNJABI_TEMPLATE) notFound();
  const selection = { weddingTheme: variant.theme, openingStyle: variant.opening, coupleCaricature: "theme-default" };
  const { draft } = readWeddingPreview(event, selection);

  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin hideChatWidget>
      <div className="bg-[#fff8ea] px-4 pb-16 pt-28 text-stone-900">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#b38a4966] bg-white p-6 sm:p-9">
          <Link href={weddingDesignsHref} className="text-sm text-[#70252b] underline">Back to Wedding Designs</Link>
          <h1 className="mt-4 font-display text-3xl sm:text-4xl">{variant.label}</h1>
          <p className="mt-2 text-lg font-semibold">{weddingPublicationPriceLabelFor(variant.slug)} <span className="text-sm font-normal">one-time publication fee</span></p>
          <ContinueWithDesign fallback={draft} design={selection} />
          <Link href={weddingDesignEditHref(variant)} className="mt-6 inline-block text-sm text-[#70252b] underline">Edit design first</Link>
        </div>
      </div>
    </SiteShell>
  );
}
