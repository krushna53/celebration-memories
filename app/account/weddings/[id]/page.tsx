import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteShell } from "@/components/layout/site-shell";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { startGuidedWeddingCheckout, startWeddingEditCheckout } from "@/features/weddings/guided-actions";
import { GARDEN_TEMPLATE, getGuidedWedding } from "@/features/weddings/guided-store";
import { WeddingCheckoutForm } from "@/features/weddings/checkout-form";
import { EditCountdown } from "@/features/weddings/edit-countdown";
import { GuidedPublishForm } from "@/features/weddings/publish-form";
import { OpenAdminButton } from "@/features/weddings/open-admin-button";
import { guidedDesignSlug, weddingPreviewCatalog, weddingWebsiteCatalog } from "@/features/weddings/preview-catalog";
import { buildInvitation, formDefaults, slugFor } from "@/features/sacred-garden/lib/invitation-form";
import { getClientUser } from "@/features/client-access/server";
import { SITE_NAME } from "@/lib/constants";
import { slugify } from "@/lib/slug";
import { editUnlockPriceLabel, weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";
import { getEditWindowSettings } from "@/services/event-edit-window";
import { reconcileWeddingPublication } from "@/services/wedding-publication-orders";

export const metadata = { title: "Your wedding invitation", robots: { index: false, follow: false } };

const primary = "inline-flex min-h-11 items-center rounded-lg bg-[#70252b] px-4 font-semibold text-white";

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
  const { event, paid, published, orders, canEdit, editableUntil } = found;
  const design = event.designConfig ?? {};
  const designSlug = guidedDesignSlug(event);
  const website = event.templateSlug === GARDEN_TEMPLATE;
  const designLabel = website ? `${weddingWebsiteCatalog.find((item) => item.slug === designSlug)?.label ?? "Wedding"} website` : weddingPreviewCatalog.find((item) => item.slug === designSlug)?.label ?? "Your custom design";
  const priceLabel = weddingPublicationPriceLabelFor(designSlug);
  const justReturned = orders.find((order) => order.id === query.order);
  const pending = justReturned?.status === "pending";
  const inReview = orders.some((order) => order.status === "review");
  const unlocked = justReturned?.kind === "edit" && justReturned.status === "paid";
  const built = designSlug === "sacred-garden" && paid && canEdit ? buildInvitation({ ...formDefaults, ...design }) : null;
  const needsSeal = built && !built.envelope.ready && !built.opening;
  const names = website ? event.honoreeName : [design.bride, design.groom].filter(Boolean).join(" & ") || event.honoreeName;
  const editHref = `/account/weddings/${event.id}/edit`;
  const editDays = published && !canEdit ? (await getEditWindowSettings()).unlockDays : 0;

  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin hideChatWidget>
      <div className="bg-[#fff8ea] px-4 pb-16 pt-28 text-stone-900">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#b38a4966] bg-white p-6 sm:p-9">
          <p className="text-xs uppercase tracking-[0.25em] text-[#70252b]">{designLabel}</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl">{names}</h1>
          <Link href={`/account/weddings/${event.id}/preview`} target="_blank" className="mt-2 inline-block text-sm text-[#70252b] underline">
            Preview your invitation
          </Link>
          {needsSeal && <p className="mt-4 rounded-lg bg-[#fdf1d8] px-3 py-2 text-sm">
            Your website includes a wax seal with your initials. <Link href={editHref} className="font-semibold text-[#70252b] underline">Make your seal</Link>
          </p>}
          {inReview && <p className="mt-4 rounded-lg bg-stone-100 px-3 py-2 text-sm">A payment needs a manual check. Contact EveryMoment and we&rsquo;ll sort it out.</p>}
          {pending && <p className="mt-4 rounded-lg bg-stone-100 px-3 py-2 text-sm">Payment confirmation is pending. Refresh this page in a moment.</p>}

          {published ? <div className="mt-6 space-y-4">
            <p className="text-lg font-semibold">Your invitation is live.</p>
            <Link href={`/events/${event.slug}`} className="block break-all text-[#70252b] underline">everymoment.in/events/{event.slug}</Link>
            <a href={`https://wa.me/?text=${encodeURIComponent(`You're invited! https://everymoment.in/events/${event.slug}`)}`} target="_blank" rel="noreferrer"
              className={primary}>Share on WhatsApp</a>
            <OpenAdminButton eventId={event.id} />
            <div className="border-t border-stone-200 pt-4">
              <p className="font-semibold">Plan it together</p>
              <p className="mt-1 text-sm text-stone-600">
                Add family or friends with their email. They get an email to sign in, and the same access you have:
                editing this invitation, guests, RSVPs and memories.
              </p>
              <div className="mt-3"><OpenAdminButton eventId={event.id} target="team" /></div>
            </div>
            <div className="border-t border-stone-200 pt-4">
              {canEdit && editableUntil ? <div className="space-y-3">
                {unlocked && <p className="font-semibold">Thank you! Editing is open again.</p>}
                <EditCountdown until={editableUntil} timezone={event.timezone} />
                <Link href={editHref} className={primary}>Edit invitation</Link>
              </div> : <div>
                {editableUntil && <EditCountdown until={editableUntil} timezone={event.timezone} />}
                <p className="mt-3 font-semibold">Need to change something?</p>
                <p className="mt-1 text-sm text-stone-600">Unlock editing for {editDays} {editDays === 1 ? "day" : "days"} for {editUnlockPriceLabel}.</p>
                <WeddingCheckoutForm priceLabel={editUnlockPriceLabel} start={startWeddingEditCheckout.bind(null, event.id)} />
              </div>}
            </div>
          </div>
            : paid ? <div className="mt-6">
              <p className="text-lg font-semibold">Thank you for your payment!</p>
              <p className="mt-1 text-stone-700">Check your details, then choose a web address and publish your invitation for your guests.</p>
              <Link href={editHref} className="mt-3 inline-block text-sm text-[#70252b] underline">Edit details before publishing</Link>
              <GuidedPublishForm eventId={event.id} suggestion={(website && slugFor(design)) || slugify(`${names} wedding`)} />
            </div>
            : <div className="mt-6">
              <p className="text-lg font-semibold">{priceLabel} <span className="text-sm font-normal">one-time publication fee</span></p>
              <p className="mt-1 text-sm text-stone-600">Your edits are saved. Check the date, venue and ceremonies, then pay to choose your web address and publish.</p>
              <Link href={editHref} className="mt-3 inline-block text-sm text-[#70252b] underline">Edit your invitation</Link>
              <WeddingCheckoutForm priceLabel={priceLabel} start={startGuidedWeddingCheckout.bind(null, event.id)} />
            </div>}
        </div>
      </div>
    </SiteShell>
  );
}
