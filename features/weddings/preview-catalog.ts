import { PALACE_3D_OPENING } from "@/features/client-access/wedding-fields";
import type { WeddingThemeId } from "@/lib/wedding-themes";
import { WI } from "@/features/invite-studio/lib/routes.mjs";
import { regionalInviteCatalog } from "@/lib/wedding-regional-themes";

/** Generic "Designs" gallery URLs: wedding designs and every other occasion (birthdays, reunions…). */
export const weddingDesignsHref = `${WI}/designs`;
export const otherDesignsHref = "/designs/others";
/** The EveryMoment Wedding home page (cards, reels and wedding websites); the studio header's "Home". */
export const weddingInvitationsHref = WI;
/** The design editor for the Punjabi demo wedding (every "Edit design" link opens it). */
export const WEDDING_EDITOR_PATH = "/events/wedding/edit";

interface WeddingPreviewDesign {
  slug: string;
  label: string;
  theme: WeddingThemeId;
  opening: string;
  image: string;
  /** A 768px-wide copy for gallery cards, when the full artwork is heavy. */
  cardImage?: string;
  /** One line under the name in the gallery (the regional designs). */
  description?: string;
}

/** Sold at its own price (lib/wedding-publication.ts). */
export const PALACE_3D_SLUG = "royal-palace-3d";

export const weddingPreviewCatalog: readonly WeddingPreviewDesign[] = [
  { slug: PALACE_3D_SLUG, label: "Royal Palace 3D", theme: "royalV2", opening: PALACE_3D_OPENING, image: "palace-3d/scene.webp",
    description: "Fly through a candlelit palace to a 3D card with your names." },
  { slug: "royal-punjabi-palace", label: "Royal Punjabi Palace", theme: "royal", opening: "curtain-gold", image: "couple-caricature.webp", cardImage: "couple-caricature-card.webp" },
  { slug: "royal-punjabi-palace-v2", label: "Royal Punjabi Palace v2", theme: "royalV2", opening: "curtain-gold", image: "royal-palace-v2.webp" },
  { slug: "modern-luxury", label: "Modern Luxury", theme: "editorial", opening: "ivory-rose", image: "editorial-decor.webp" },
  { slug: "punjabi-phulkari", label: "Punjabi Phulkari", theme: "phulkari", opening: "curtain-phulkari", image: "phulkari-couple.webp", cardImage: "phulkari-couple-card.webp" },
  { slug: "punjabi-phulkari-v2", label: "Punjabi Phulkari v2", theme: "phulkariV2", opening: "curtain-phulkari-v2", image: "phulkari-decor.webp" },
  { slug: "cinematic-wedding", label: "Cinematic Wedding", theme: "cinematic", opening: "curtain-velvet", image: "cinematic-decor.webp" },
  { slug: "royal-rajasthani", label: "Royal Rajasthani", theme: "rajasthani", opening: "palace-gold", image: "rajasthani-decor.webp" },
  { slug: "christian-elegance", label: "Christian Elegance", theme: "christian", opening: "curtain-ivory", image: "christian-decor.webp" },
  { slug: "maharashtrian-tradition", label: "Maharashtrian Tradition", theme: "maharashtrian", opening: "curtain-gold", image: "maharashtrian-decor.webp" },
  { slug: "south-indian-heritage", label: "South Indian Heritage", theme: "southIndian", opening: "envelope", image: "south-indian-decor.webp" },
  { slug: "royal-wax-seal", label: "Royal Wax Seal", theme: "royal", opening: "envelope", image: "royal-decor.webp" },
  { slug: "candlelit-envelope", label: "Candlelit Envelope", theme: "cinematic", opening: "burgundy", image: "cinematic-detail.webp" },
  // Regional designs (lib/wedding-regional-themes.ts): the invite has its own seal-and-ribbon opening
  ...regionalInviteCatalog.map(({ theme, id, slug, label, description }) => ({
    slug, label, theme: theme as WeddingThemeId, opening: "none", image: `regional/${id}/scene.webp`, description,
  })),
];

interface WeddingWebsiteDesign {
  slug: string;
  label: string;
  description: string;
  /** The live sample. */
  href: string;
  /** Picture in /public. */
  image: string;
}

/** Complete wedding websites, first in the gallery. The website maker makes them (its designs: features/sacred-garden/lib/website-designs.js), not the invitation editor. */
export const weddingWebsiteCatalog: readonly WeddingWebsiteDesign[] = [
  { slug: "sacred-garden", label: "Sacred Garden", description: "A wax-sealed envelope that opens onto a rose garden arch.",
    href: `${WI}/websites/wedding-kabir-aditi`, image: "/invites/sacred-garden/card.webp" },
  { slug: "royal-elephant", label: "Royal Elephant", description: "A wine-red folded card that opens onto a palace mandap.",
    href: `${WI}/websites/wedding-kaushik-ankita`, image: "/invites/royal-elephant/card.webp" },
  { slug: "curtain-card", label: "Curtain Card", description: "Silk curtains that part for a mountain sunset love story.",
    href: `${WI}/websites/wedding-nikhil-rhea`, image: "/invites/curtain-card/card.webp" },
];

/** The website maker, in this design. */
export const weddingWebsiteEditHref = (slug: string) => `${WI}/websites/create?design=${slug}`;

export function weddingDesignEditHref(design: WeddingPreviewDesign): string {
  const selection = new URLSearchParams({
    weddingTheme: design.theme,
    openingStyle: design.opening,
    coupleCaricature: "theme-default",
  });
  return `${WEDDING_EDITOR_PATH}?${selection}`;
}

/** What a saved wedding is sold as: a website design (weddingWebsiteCatalog), or its invitation design. */
export function guidedDesignSlug(event: { templateSlug: string; designConfig?: Record<string, string> | null }): string {
  return event.templateSlug === "sacred-garden" ? event.designConfig?.showcase || "sacred-garden"
    : weddingDesignSlugFor(event.designConfig?.weddingTheme, event.designConfig?.openingStyle);
}

/**
 * The catalogue design a theme + opening pair matches (its price applies), or "custom" for a combination made in the editor.
 * The 3D opening is what Royal Palace 3D is priced for, so it counts as that design with any theme.
 */
export function weddingDesignSlugFor(theme: string | undefined, opening: string | undefined): string {
  if (opening === PALACE_3D_OPENING) return PALACE_3D_SLUG;
  return weddingPreviewCatalog.find((design) => design.theme === theme && design.opening === opening)?.slug ?? "custom";
}
