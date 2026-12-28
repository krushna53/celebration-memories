import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { SiteShell } from "@/components/layout/site-shell";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { ListingDetail } from "@/features/discover/listing-detail";
import { getListingBySlug, isDemoListing } from "@/services/marketplace-listings";

export const dynamic = "force-dynamic";

interface ListingPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ListingPageProps): Promise<Metadata> {
  const { slug } = await params;
  const listing = await getListingBySlug(slug);
  if (!listing) return { title: "Listing not found — EveryMoment" };
  return {
    title: `${listing.displayName} — EveryMoment Discover`,
    description: listing.tagline ?? listing.aiSummary ?? listing.description ?? undefined,
    robots: isDemoListing(slug) ? { index: false, follow: true } : undefined,
  };
}

export default async function ListingPage({ params }: ListingPageProps) {
  const { slug } = await params;
  const listing = await getListingBySlug(slug);
  if (!listing) notFound();

  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} showLogin>
      <ListingDetail listing={listing} />
    </SiteShell>
  );
}
