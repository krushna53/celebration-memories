import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/constants";
import { listPublicEvents } from "@/services/events";
import { listAllPublicListingSlugs, listPublicDirectoryPaths } from "@/services/marketplace-listings";
import { LANDING_PAGES } from "@/features/seo/landing-pages";
import { REELS, reelHref, reelsHref } from "@/lib/ai-wedding-reels";
import { SHOWCASE_SITES } from "@/features/wedding-showcase/showcase-sites";
import { weddingDesignsHref, weddingInvitationsHref } from "@/features/weddings/preview-catalog";

/**
 * Static routes, the search landing pages, the wedding samples, every public
 * event, and the vendor listings and directory pages that have real content —
 * generated at request time, so newly approved events and listings show up
 * without a redeploy. Private events, unapproved/paused listings and empty
 * directory pages are deliberately left out.
 */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    ...LANDING_PAGES.map((page) => ({ url: `${SITE_URL}/${page.slug}`, changeFrequency: "monthly" as const, priority: 0.9 })),
    { url: `${SITE_URL}${weddingDesignsHref}`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/wedding/webpages`, changeFrequency: "weekly", priority: 0.8 },
    ...SHOWCASE_SITES.map((site) => ({ url: `${SITE_URL}/wedding/webpages/${site.slug}`, changeFrequency: "monthly" as const, priority: 0.5 })),
    { url: `${SITE_URL}${weddingInvitationsHref}/websites/create`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}${reelsHref}`, changeFrequency: "monthly", priority: 0.9 },
    ...REELS.map((reel) => ({ url: `${SITE_URL}${reelHref(reel.slug)}`, changeFrequency: "monthly" as const, priority: 0.6 })),
    { url: `${SITE_URL}/ai-invitation-image`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/events`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/discover`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/pricing`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/consultation`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/corporate`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/email-campaigns`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/designs/others`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/business`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/roles`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/guide`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/templates/submit`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/about`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/faq`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/contact`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/refund-policy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/shipping-policy`, changeFrequency: "yearly", priority: 0.2 },
  ];

  let eventRoutes: MetadataRoute.Sitemap = [];
  try {
    const events = await listPublicEvents();
    eventRoutes = events.map((event) => ({
      url: `${SITE_URL}/events/${event.slug}`,
      lastModified: event.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch (err) {
    console.error("sitemap failed to load public events:", err);
  }

  let listingRoutes: MetadataRoute.Sitemap = [];
  try {
    const listings = await listAllPublicListingSlugs();
    listingRoutes = listings.map((listing) => ({
      url: `${SITE_URL}/listing/${listing.slug}`,
      lastModified: listing.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }));
  } catch (err) {
    console.error("sitemap failed to load public listings:", err);
  }

  // Only directory pages with a real vendor on them. Listing every category/city
  // combination put ~200 empty pages in front of the pages that matter.
  let marketplaceRoutes: MetadataRoute.Sitemap = [];
  try {
    marketplaceRoutes = (await listPublicDirectoryPaths()).map((path) => ({
      url: `${SITE_URL}/${path}`,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    }));
  } catch (err) {
    console.error("sitemap failed to load marketplace directory pages:", err);
  }

  return [...staticRoutes, ...eventRoutes, ...listingRoutes, ...marketplaceRoutes];
}
