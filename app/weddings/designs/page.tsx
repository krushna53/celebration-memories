import Image from "next/image";
import Link from "next/link";
import { ArrowRight, PenLine, Play } from "lucide-react";
import { designThumbFonts } from "@/components/DesignThumb/fonts";
import WeddingShell from "@/features/invite-studio/components/WeddingShell";
import { CoupleDesignThumb } from "@/features/weddings/couple-design-thumb";
import { weddingPreviewSample } from "@/features/weddings/preview-samples";
import { coupleThumbDetails } from "@/features/weddings/thumb-details";
import { WEDDING_EDITOR_PATH, weddingDesignEditHref, weddingDesignsHref, weddingPreviewCatalog, weddingWebsiteCatalog, weddingWebsiteEditHref } from "@/features/weddings/preview-catalog";

import { WalkthroughVideo } from "@/features/platform/walkthrough-video";
import { weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";

export const metadata = {
  title: "Indian Wedding Invitation Designs: Punjabi, Rajasthani & More | EveryMoment",
  description:
    "Browse digital wedding invitation designs in Punjabi, Rajasthani, Gujarati, Bengali, Maharashtrian, Telugu, South Indian, Christian and modern styles, with live preview.",
};

export default function WeddingDesigns() {
  return (
    <WeddingShell active={weddingDesignsHref}>
      <div className="min-h-screen bg-[#fff8ea] px-4 pb-10 pt-8 text-stone-900 sm:px-8 sm:pb-16 sm:pt-12">
        <div className="mx-auto max-w-6xl">
          <h1 className="whitespace-nowrap font-display text-[clamp(1.3rem,6.4vw,3.75rem)] leading-tight">Wedding invitation designs</h1>
          <p className="mt-3 max-w-xl text-stone-700">Explore {weddingWebsiteCatalog.length + weddingPreviewCatalog.length} wedding designs in Punjabi, Rajasthani, Gujarati, Bengali, Maharashtrian, Telugu, South Indian, Christian and modern styles. Open any one to see it with sample details.</p>
          <Link href={WEDDING_EDITOR_PATH}
            className="group mt-6 inline-flex min-h-12 items-center gap-3 rounded-full bg-gradient-to-b from-[#8a2d35] to-[#5f1c22] py-2 pl-2 pr-6 text-[0.95rem] font-semibold text-white shadow-[0_10px_24px_-12px_rgba(95,28,34,0.8)] ring-1 ring-inset ring-white/15 transition hover:-translate-y-0.5 hover:shadow-[0_14px_28px_-12px_rgba(95,28,34,0.9)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#70252b] active:translate-y-0">
            <span className="grid size-9 place-items-center rounded-full bg-white/15" aria-hidden="true"><PenLine size={17} /></span>
            Open the editor
            <ArrowRight size={17} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </Link>
          <a href="#how-it-works" className="ml-1 mt-3 flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-[#70252b] underline underline-offset-4 sm:ml-5 sm:mt-0 sm:inline-flex">
            <Play size={15} aria-hidden="true" />
            Watch how it works (1 min)
          </a>
          <ul className={`${designThumbFonts} mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3`}>
            {weddingWebsiteCatalog.map((site) => (
              <DesignCard key={site.slug} slug={site.slug} label={site.label} description={site.description} editHref={weddingWebsiteEditHref(site.slug)}>
                {/* a plain link: each sample is a full page of its own, with its own opening, scripts and styles */}
                {(details) => <a className={cardLink} href={site.href}>
                  <Image src={site.image} alt="" width={960} height={640} className="aspect-[3/2] w-full object-cover" />
                  {details}
                </a>}
              </DesignCard>
            ))}
            {weddingPreviewCatalog.map((design) => (
              <DesignCard key={design.slug} slug={design.slug} label={design.label} description={design.description} editHref={weddingDesignEditHref(design)}>
                {(details) => <Link className={cardLink} href={`${weddingDesignsHref}/${design.slug}`}>
                  <CoupleDesignThumb slug={design.slug} src={`/punjabi-wedding/${design.cardImage ?? design.image}`} sample={coupleThumbDetails(weddingPreviewSample(design.slug))} />
                  {details}
                </Link>}
              </DesignCard>
            ))}
          </ul>
          <section id="how-it-works" aria-labelledby="how-it-works-heading"
            className="mt-14 grid scroll-mt-24 items-center gap-8 rounded-2xl border border-[#b38a4966] bg-white p-6 sm:p-10 md:grid-cols-[1fr_300px]">
            <div>
              <h2 id="how-it-works-heading" className="font-display text-2xl sm:text-3xl">How to make your invitation</h2>
              <ol className="mt-5 grid list-decimal gap-3 pl-5 text-stone-700 marker:font-semibold marker:text-[#70252b]">
                <li>Pick a design you love.</li>
                <li>Add your names, families, venue and ceremonies.</li>
                <li>See it open just like your guests will.</li>
                <li>Pay, choose your web address and share the link on WhatsApp.</li>
              </ol>
              <p className="mt-5 text-sm text-stone-600">The video uses a made-up couple and has no sound.</p>
            </div>
            <WalkthroughVideo
              name="wedding-invitation"
              label="One-minute silent video: picking a wedding design, adding the details, previewing it and sharing the live invitation"
              width={720}
              height={1280}
              className="mx-auto max-w-[300px]"
            />
          </section>
        </div>
      </div>
    </WeddingShell>
  );
}

const cardLink = "group block focus-visible:outline focus-visible:outline-offset-[-3px]";

/** One design: its picture and name (a link around `details`), then Edit and Pay. */
function DesignCard({ slug, label, description, editHref, children }: {
  slug: string; label: string; description?: string; editHref: string; children: (details: React.ReactNode) => React.ReactNode;
}) {
  const price = weddingPublicationPriceLabelFor(slug);
  return (
    <li className="overflow-hidden rounded-2xl border border-[#b38a4966] bg-white">
      {children(
        <div className="flex min-h-16 items-center justify-between gap-3 px-5 py-3">
          <div>
            <h2 className="font-display text-xl group-hover:underline">{label}</h2>
            {description && <p className="mt-1 text-sm text-stone-600">{description}</p>}
          </div>
          <span className="text-[#70252b]" aria-hidden="true">↗</span>
        </div>,
      )}
      <div className="grid grid-cols-2 gap-2.5 px-5 pb-5">
        <Link href={editHref} aria-label={`Edit ${label}`}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#70252b] px-2 text-center text-sm font-semibold text-[#70252b] hover:bg-[#fff8ea]">
          Edit design
        </Link>
        <Link href={`${weddingDesignsHref}/${slug}/checkout`} aria-label={`Pay ${price} for ${label}`}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#70252b] px-2 text-center text-sm font-semibold text-white hover:bg-[#572027]">
          Pay {price}
        </Link>
      </div>
    </li>
  );
}
