import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/layout/site-shell";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { weddingDesignEditHref, weddingDesignsHref, weddingPreviewCatalog } from "@/features/weddings/preview-catalog";
import { SITE_NAME } from "@/lib/constants";
import { weddingPublicationPriceLabel } from "@/lib/wedding-publication";

export const metadata = { title: "Wedding invitation checkout", robots: { index: false, follow: false } };

export default async function WeddingPreviewCheckout({ params }: { params: Promise<{ slug: string; design: string }> }) {
  const { slug, design } = await params;
  const variant = weddingPreviewCatalog.find((item) => item.slug === design);
  if (slug !== PUNJABI_DEMO_SLUG || !variant) notFound();

  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin hideChatWidget>
      <div className="bg-[#fff8ea] px-4 pb-16 pt-28 text-stone-900">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#b38a4966] bg-white p-6 sm:p-9">
          <Link href={weddingDesignsHref} className="text-sm text-[#70252b] underline">Back to Wedding Designs</Link>
          <h1 className="mt-4 font-display text-3xl sm:text-4xl">{variant.label}</h1>
          <p className="mt-2 text-lg font-semibold">{weddingPublicationPriceLabel} <span className="text-sm font-normal">one-time publication fee</span></p>
          <p className="mt-6 text-stone-700">Checkout is currently unavailable while Cashfree testing is pending. You can edit and preview your design for free.</p>
          <Link href={weddingDesignEditHref(variant)} className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-[#70252b] px-4 font-semibold text-white">
            Edit design
          </Link>
        </div>
      </div>
    </SiteShell>
  );
}
