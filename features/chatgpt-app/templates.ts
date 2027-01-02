import { weddingDesignEditHref, weddingPreviewCatalog, weddingWebsiteCatalog, weddingWebsiteEditHref } from "@/features/weddings/preview-catalog";
import { TEMPLATE_CATALOG, type TemplateSummary } from "@/lib/template-catalog";

/**
 * Public wedding templates as the ChatGPT app shows them. The catalog
 * (lib/template-catalog.ts) stays the source of truth for which templates
 * exist; this file only picks the public, wedding-tagged ones and adds
 * customer-facing copy — catalog descriptions are written for the admin
 * picker. The website gallery's designs (features/weddings/preview-catalog.ts)
 * are added to them, so a design added there shows up here by itself. Pure (no I/O), so the MCP tools and tests share it.
 */

export interface PublicWeddingTemplate {
  /** Stable public id — the catalog slug. */
  id: string;
  name: string;
  description: string;
  style: string;
  highlights: string[];
  previewImageUrl: string;
  /** A live sample wedding shown in this design, or null if none is published. */
  previewUrl: string | null;
  /** Opens the maker with this design, where the couple type their details. */
  createUrl: string;
  available: boolean;
}

interface WeddingCopy {
  description: string;
  highlights: string[];
  /**
   * The design keeps its own content (events.design_config), so another
   * event re-rendered in it would show the design's default form text, not
   * that event's details. Only a demo event built in this design can preview it.
   */
  ownContent?: boolean;
}

/** A published sample wedding event (services/demo-events.ts). */
export interface DemoWedding {
  slug: string;
  templateSlug: string;
}

/** Sections every section-stack template renders (lib/section-registry.ts); hosts can hide or reorder them. */
const SECTION_STACK = ["Countdown", "Invitation", "Event details with map", "Photo gallery", "Our story timeline", "Online RSVP", "Guest memory wall"];

/** Customer-facing copy, keyed by catalog slug. A wedding template without an entry here is not listed. */
const WEDDING_COPY: Record<string, WeddingCopy> = {
  "sacred-garden": {
    description:
      "Cream paper, roses and gold script. Guests open a wax-sealed envelope film with the couple's initials, then scroll through the welcome, schedule, venue and RSVP.",
    highlights: ["Wax-seal envelope opening film", "Blessing line and family names", "Countdown", "Schedule of functions", "Venue map", "Dress code and gift note", "Online RSVP", "Background music"],
    ownContent: true,
  },
  "ivory-blush": {
    description: "Deep plum with rose-blush accents and a tall, elegant serif.",
    highlights: SECTION_STACK,
  },
  "emerald-vow": {
    description: "Deep emerald and gold foil with refined Playfair Display headings.",
    highlights: SECTION_STACK,
  },
};

const isPublicWeddingTemplate = (t: TemplateSummary) => !t.access && !t.requiresCardTheme && Boolean(t.occasions?.includes("wedding")) && t.slug in WEDDING_COPY;

/** Ids of every public wedding template, in catalog order. */
export function publicWeddingTemplateIds(): string[] {
  return TEMPLATE_CATALOG.filter(isPublicWeddingTemplate).map((t) => t.slug);
}

/**
 * A live sample for `t`: a demo wedding built in that design, else (for
 * section-stack designs only) a demo re-rendered in it via
 * /events/<slug>/preview/<template>; null when neither exists.
 */
function previewUrlFor(t: TemplateSummary, siteUrl: string, demos: DemoWedding[]): string | null {
  const own = demos.find((d) => d.templateSlug === t.slug);
  if (own) return `${siteUrl}/events/${own.slug}`;
  if (WEDDING_COPY[t.slug]?.ownContent) return null;
  const host = demos.find((d) => !WEDDING_COPY[d.templateSlug]?.ownContent);
  return host ? `${siteUrl}/events/${host.slug}/preview/${t.slug}` : null;
}

export function toPublicWeddingTemplate(t: TemplateSummary, siteUrl: string, demos: DemoWedding[]): PublicWeddingTemplate {
  const copy = WEDDING_COPY[t.slug]!;
  const previewUrl = previewUrlFor(t, siteUrl, demos);
  return {
    id: t.slug,
    name: t.name,
    description: copy.description,
    style: t.category,
    highlights: copy.highlights,
    previewImageUrl: new URL(t.thumbnail, siteUrl).toString(),
    previewUrl,
    createUrl: `${siteUrl}${t.slug === "sacred-garden" ? weddingWebsiteEditHref(t.slug) : "/wedding-websites/create"}`,
    available: true,
  };
}

/** The gallery's one-line text for designs that have none of their own there. */
const GALLERY_COPY: Record<string, { description: string; style?: string }> = {
  "royal-palace-3d": { description: "A flight through a candlelit palace to a 3D card with the couple's names." },
  "royal-punjabi-palace": { description: "A Punjabi palace wedding with a couple caricature, behind gold curtains." },
  "royal-punjabi-palace-v2": { description: "The Punjabi palace design with new artwork, behind gold curtains." },
  "modern-luxury": { description: "A clean, modern look with an ivory rose envelope.", style: "modern" },
  "punjabi-phulkari": { description: "Bright Punjabi phulkari embroidery and marigolds, with a couple caricature." },
  "punjabi-phulkari-v2": { description: "The phulkari design with new embroidered artwork and curtains." },
  "cinematic-wedding": { description: "A dramatic film-like look behind burgundy velvet curtains.", style: "romantic" },
  "royal-rajasthani": { description: "A Rajasthani palace look that opens through an arch with a gold seal." },
  "christian-elegance": { description: "A graceful church wedding look behind ivory floral curtains.", style: "formal" },
  "maharashtrian-tradition": { description: "A Maharashtrian wedding look behind gold curtains." },
  "south-indian-heritage": { description: "A South Indian wedding look in a wax-sealed envelope." },
  "royal-wax-seal": { description: "The royal design in a wax-sealed envelope." },
  "candlelit-envelope": { description: "A warm candlelit look in a burgundy envelope.", style: "romantic" },
};
const WEBSITE_HIGHLIGHTS = ["Wedding website with its own link", "Schedule of functions", "Photo gallery", "Venue map", "Online RSVP", "Background music"];
const INVITATION_HIGHLIGHTS = ["Animated opening", "A card for each function", "Couple's story", "Travel and stay details", "Venue map", "Online RSVP"];

/** The designs of the website's gallery that lib/template-catalog.ts doesn't have. */
function galleryDesigns(siteUrl: string): PublicWeddingTemplate[] {
  const websites = weddingWebsiteCatalog.filter((d) => !(d.slug in WEDDING_COPY)).map((d) => ({
    id: d.slug, name: d.label, description: d.description, style: "romantic", highlights: WEBSITE_HIGHLIGHTS,
    previewImageUrl: `${siteUrl}${d.image}`, previewUrl: `${siteUrl}${d.href}`, createUrl: `${siteUrl}${weddingWebsiteEditHref(d.slug)}`, available: true,
  }));
  const invitations = weddingPreviewCatalog.map((d) => ({
    id: d.slug, name: d.label, description: d.description ?? GALLERY_COPY[d.slug]?.description ?? `${d.label} wedding invitation.`,
    style: GALLERY_COPY[d.slug]?.style ?? "traditional", highlights: INVITATION_HIGHLIGHTS,
    previewImageUrl: `${siteUrl}/punjabi-wedding/${d.cardImage ?? d.image}`, previewUrl: `${siteUrl}/weddings/designs/${d.slug}`,
    createUrl: `${siteUrl}${weddingDesignEditHref(d)}`, available: true,
  }));
  return [...websites, ...invitations];
}

/** Every public wedding design: the complete websites and gallery invitations first, then the section designs. */
export function listPublicWeddingTemplates(siteUrl: string, demos: DemoWedding[]): PublicWeddingTemplate[] {
  const own = TEMPLATE_CATALOG.filter(isPublicWeddingTemplate).map((t) => toPublicWeddingTemplate(t, siteUrl, demos));
  const isWebsite = (t: PublicWeddingTemplate) => weddingWebsiteCatalog.some((d) => d.slug === t.id);
  return [...own.filter(isWebsite), ...galleryDesigns(siteUrl), ...own.filter((t) => !isWebsite(t))];
}

/** null for an unknown, private or non-wedding id. */
export function findPublicWeddingTemplate(id: string, siteUrl: string, demos: DemoWedding[]): PublicWeddingTemplate | null {
  return listPublicWeddingTemplates(siteUrl, demos).find((t) => t.id === id) ?? null;
}
