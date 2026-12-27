import type { WeddingThemeId } from "@/lib/wedding-themes";
import { regionalInviteCatalog } from "@/lib/wedding-regional-themes";

/** Generic "Designs" gallery URLs: wedding designs and every other occasion (birthdays, reunions…). */
export const weddingDesignsHref = "/designs/wedding";
export const otherDesignsHref = "/designs/others";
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

export const weddingPreviewCatalog: readonly WeddingPreviewDesign[] = [
  { slug: "royal-punjabi-palace", label: "Royal Punjabi Palace", theme: "royal", opening: "curtain-gold", image: "couple-caricature.webp", cardImage: "couple-caricature-card.webp" },
  { slug: "royal-punjabi-palace-v2", label: "Royal Punjabi Palace v2", theme: "royalV2", opening: "curtain-gold", image: "royal-palace-v2.webp" },
  { slug: "modern-luxury", label: "Modern Luxury", theme: "editorial", opening: "ivory-rose", image: "editorial-decor.webp" },
  { slug: "punjabi-phulkari", label: "Punjabi Phulkari", theme: "phulkari", opening: "curtain-phulkari", image: "phulkari-couple.webp", cardImage: "phulkari-couple-card.webp" },
  { slug: "punjabi-phulkari-v2", label: "Punjabi Phulkari v2", theme: "phulkariV2", opening: "curtain-phulkari-v2", image: "phulkari-decor.webp" },
  { slug: "cinematic-wedding", label: "Cinematic Wedding", theme: "cinematic", opening: "curtain-velvet", image: "cinematic-decor.webp" },
  { slug: "royal-rajasthani", label: "Royal Rajasthani", theme: "rajasthani", opening: "palace-gold", image: "rajasthani-decor.webp" },
  { slug: "christian-elegance", label: "Christian Elegance", theme: "christian", opening: "curtain-ivory", image: "christian-decor.webp" },
  { slug: "maharashtrian-tradition", label: "Maharashtrian Tradition", theme: "maharashtrian", opening: "curtain-gold", image: "maharashtrian-decor.webp" },
  { slug: "south-indian-heritage", label: "South Indian Heritage", theme: "southIndian", opening: "ivory-wax", image: "south-indian-decor.webp" },
  { slug: "royal-wax-seal", label: "Royal Wax Seal", theme: "royal", opening: "envelope", image: "royal-decor.webp" },
  { slug: "candlelit-envelope", label: "Candlelit Envelope", theme: "cinematic", opening: "burgundy", image: "cinematic-detail.webp" },
  // Regional designs (lib/wedding-regional-themes.ts): the invite has its own seal-and-ribbon opening
  ...regionalInviteCatalog.map(({ theme, id, slug, label, description }) => ({
    slug, label, theme: theme as WeddingThemeId, opening: "none", image: `regional/${id}/card.webp`, description,
  })),
];

export function weddingDesignEditHref(design: WeddingPreviewDesign): string {
  const selection = new URLSearchParams({
    weddingTheme: design.theme,
    openingStyle: design.opening,
    coupleCaricature: "theme-default",
  });
  return `${WEDDING_EDITOR_PATH}?${selection}`;
}

/** The catalogue design a theme + opening pair matches (its price applies), or "custom" for a combination made in the editor. */
export function weddingDesignSlugFor(theme: string | undefined, opening: string | undefined): string {
  return weddingPreviewCatalog.find((design) => design.theme === theme && design.opening === opening)?.slug ?? "custom";
}
