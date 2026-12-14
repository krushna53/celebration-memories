import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/layout/site-shell";
import { AccountSignIn } from "@/features/account/account-sign-in";
import { getClientUser } from "@/features/client-access/server";
import { WeddingCheckoutForm } from "@/features/weddings/checkout-form";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getEventBySlug } from "@/services/events";
import { getWeddingPublicationOrder, reconcileWeddingPublication } from "@/services/wedding-publication-orders";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { weddingDesignEditHref, weddingDesignsHref, weddingPreviewCatalog } from "@/features/weddings/preview-catalog";
import { SITE_NAME } from "@/lib/constants";
import { weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";

export const metadata = { title: "Wedding invitation checkout", robots: { index: false, follow: false } };

export default async function WeddingPreviewCheckout({ params, searchParams }: { params: Promise<{ slug: string; design: string }>; searchParams: Promise<{ order?: string }> }) {
  const { slug, design } = await params;
  const variant = weddingPreviewCatalog.find((item) => item.slug === design);
  if (slug !== PUNJABI_DEMO_SLUG || !variant) notFound();

  const checkoutPath = `${weddingDesignsHref}/${variant.slug}/checkout`;
  const [user, event, query] = await Promise.all([getClientUser(), getEventBySlug(slug), searchParams]);
  if (!event || event.pageStatus !== "published" || event.templateSlug !== "punjabi-wedding") notFound();
  const publisher = user ? (await supabaseAdmin().from("wedding_publication_publishers")
    .select("user_id").eq("event_id", event.id).eq("user_id", user.id).maybeSingle()).data : null;
  const order = user && query.order ? await getWeddingPublicationOrder(query.order, user.id).catch(() => null) : null;
  const status = order?.design_slug === variant.slug
    ? await reconcileWeddingPublication(order.id, user?.id).catch(() => "pending") : undefined;

  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin hideChatWidget>
      <div className="bg-[#fff8ea] px-4 pb-16 pt-28 text-stone-900">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#b38a4966] bg-white p-6 sm:p-9">
          <Link href={weddingDesignsHref} className="text-sm text-[#70252b] underline">Back to Wedding Designs</Link>
          <h1 className="mt-4 font-display text-3xl sm:text-4xl">{variant.label}</h1>
          <p className="mt-2 text-lg font-semibold">{weddingPublicationPriceLabelFor(variant.slug)} <span className="text-sm font-normal">one-time publication fee</span></p>
          {status === "published" ? <p className="mt-6">Payment received. Your selected design has been published.</p>
            : status === "review" ? <p className="mt-6">Payment received. The invitation changed during checkout. Contact EveryMoment to apply your design.</p>
            : status === "pending" ? <p className="mt-6">Payment confirmation is pending. Refresh this page to check its status.</p>
            : !user ? <div className="mt-6 space-y-3">
              <p>Sign in with the verified account authorized to publish this invitation.</p>
              <AccountSignIn next={checkoutPath} sentMessage="Check your email for a sign-in link, then return to checkout." />
            </div>
            : publisher ? <WeddingCheckoutForm design={variant.slug} />
            : <p className="mt-6">This account does not have publishing access to this invitation.</p>}
          <Link href={weddingDesignEditHref(variant)} className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-[#70252b] px-4 font-semibold text-white">
            Edit design
          </Link>
        </div>
      </div>
    </SiteShell>
  );
}
