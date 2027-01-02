import { SITE_URL } from "@/lib/constants";
import { PALACE_3D_OPENING } from "@/features/client-access/wedding-fields";
import { PALACE_3D_SLUG, weddingPreviewCatalog, weddingWebsiteCatalog } from "@/features/weddings/preview-catalog";

/**
 * The picture a shared wedding link shows in WhatsApp, Facebook, iMessage…: one per design, without anyone's names, in
 * public/punjabi-wedding/share/<design>.jpg. A 1200×630 JPEG under 300 KB, as some of these apps skip WebP and big files.
 * A deploy preview points at its own copy (SHARE_IMAGE_ORIGIN, next.config.ts): the live site may not have the picture yet.
 */
const shareImageUrl = (slug: string) => new URL(`/punjabi-wedding/share/${slug}.jpg`, process.env.SHARE_IMAGE_ORIGIN || SITE_URL).href;

/** These themes' first design is pictured with its drawn couple, which is not the couple getting married. */
const NO_COUPLE: Record<string, string> = { royal: "royal-wax-seal", phulkari: "punjabi-phulkari-v2" };

const designs = [...weddingWebsiteCatalog, ...weddingPreviewCatalog];

/** The design's picture; null for an unknown design. */
export function weddingDesignShareImage(slug: string): string | null {
  return designs.some((design) => design.slug === slug) ? shareImageUrl(slug) : null;
}

/** A couple's own wedding: the picture of the design it uses. Null for any other event. */
export function weddingEventShareImage(event: { templateSlug: string; designConfig?: Record<string, string> | null }): string | null {
  const design = event.designConfig ?? {};
  if (event.templateSlug === "sacred-garden") return shareImageUrl(weddingWebsiteCatalog.find(({ slug }) => slug === design.showcase)?.slug ?? "sacred-garden");
  if (event.templateSlug !== "punjabi-wedding") return null;
  if (design.openingStyle === PALACE_3D_OPENING) return shareImageUrl(PALACE_3D_SLUG);
  return shareImageUrl(NO_COUPLE[design.weddingTheme ?? ""] ?? weddingPreviewCatalog.find(({ slug, theme }) => slug !== PALACE_3D_SLUG && theme === design.weddingTheme)?.slug ?? "royal-wax-seal");
}

/** Open Graph and Twitter tags for a page that shows one design. */
export function weddingShareTags(slug: string, title: string, description: string) {
  const url = weddingDesignShareImage(slug);
  const images = url ? [{ url, width: 1200, height: 630, alt: title }] : undefined;
  return { openGraph: { title, description, type: "website" as const, images }, twitter: { card: "summary_large_image" as const, title, description, images: url ? [url] : undefined } };
}
