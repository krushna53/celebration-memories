import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteShell } from "@/components/layout/site-shell";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { startGuidedWeddingCheckout } from "@/features/weddings/guided-actions";
import { getGuidedWedding } from "@/features/weddings/guided-store";
import { WeddingCheckoutForm } from "@/features/weddings/checkout-form";
import { GuidedPublishForm } from "@/features/weddings/publish-form";
import { weddingDesignSlugFor, weddingPreviewCatalog } from "@/features/weddings/preview-catalog";
import { getClientUser } from "@/features/client-access/server";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { SITE_NAME } from "@/lib/constants";
import { slugify } from "@/lib/slug";
import { weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";
import { reconcileWeddingPublication } from "@/services/wedding-publication-orders";

export const metadata = { title: "Your wedding invitation", robots: { index: false, follow: false } };

export default async function GuidedWeddingPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ order?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!(await getClientUser())) redirect("/account/weddings/resume");
  let found = await getGuidedWedding(id);
  if (!found) notFound();
  // Back from Cashfree: confirm the payment now rather than waiting for the webhook.
  const returned = query.order && found.orders.find((order) => order.id === query.order);
  if (returned && returned.status === "pending") {
    await reconcileWeddingPublication(returned.id, found.user.id).catch(() => undefined);
    found = (await getGuidedWedding(id)) ?? found;
  }
  const { event, paid, published, orders } = found;
  const design = event.designConfig ?? {};
  const designSlug = weddingDesignSlugFor(design.weddingTheme, design.openingStyle);
  const designLabel = weddingPreviewCatalog.find((item) => item.slug === designSlug)?.label ?? "Your custom design";
  const priceLabel = weddingPublicationPriceLabelFor(designSlug);
  const pending = !paid && orders.some((order) => order.id === query.order && order.status === "pending");
  const inReview = !paid && orders.some((order) => order.status === "review");
  const names = [design.bride, design.groom].filter(Boolean).join(" & ") || event.honoreeName;

  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin hideChatWidget>
      <div className="bg-[#fff8ea] px-4 pb-16 pt-28 text-stone-900">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#b38a4966] bg-white p-6 sm:p-9">
          <p className="text-xs uppercase tracking-[0.25em] text-[#70252b]">{designLabel}</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl">{names}</h1>
          <Link href={`/account/weddings/${event.id}/preview`} target="_blank" className="mt-2 inline-block text-sm text-[#70252b] underline">
            Preview your invitation
          </Link>

          {published ? <div className="mt-6 space-y-3">
            <p className="text-lg font-semibold">Your invitation is live.</p>
            <Link href={`/events/${event.slug}`} className="block break-all text-[#70252b] underline">everymoment.in/events/{event.slug}</Link>
            <a href={`https://wa.me/?text=${encodeURIComponent(`You're invited! https://everymoment.in/events/${event.slug}`)}`} target="_blank" rel="noreferrer"
              className="inline-flex min-h-11 items-center rounded-lg bg-[#70252b] px-4 font-semibold text-white">Share on WhatsApp</a>
          </div>
            : paid ? <div className="mt-6">
              <p className="text-lg font-semibold">Thank you for your payment!</p>
              <p className="mt-1 text-stone-700">Choose a web address and publish your invitation for your guests.</p>
              <GuidedPublishForm eventId={event.id} suggestion={slugify(`${names} wedding`)} />
            </div>
            : inReview ? <p className="mt-6">Payment received. Contact EveryMoment and we&rsquo;ll publish your invitation.</p>
            : pending ? <p className="mt-6">Payment confirmation is pending. Refresh this page in a moment.</p>
            : <div className="mt-6">
              <p className="text-lg font-semibold">{priceLabel} <span className="text-sm font-normal">one-time publication fee</span></p>
              <p className="mt-1 text-sm text-stone-600">Your edits are saved. After paying you choose your web address and publish.</p>
              <WeddingCheckoutForm priceLabel={priceLabel} start={startGuidedWeddingCheckout.bind(null, event.id)} />
              <Link href={`/events/${PUNJABI_DEMO_SLUG}/edit`}
                className="mt-5 inline-block text-sm text-[#70252b] underline">Keep editing</Link>
            </div>}
        </div>
      </div>
    </SiteShell>
  );
}
