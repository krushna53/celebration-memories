import { TEMPLATE_CATALOG, type TemplateSummary } from "@/lib/template-catalog";

/**
 * Public wedding templates as the ChatGPT app shows them. The catalog
 * (lib/template-catalog.ts) stays the source of truth for which templates
 * exist; this file only picks the public, wedding-tagged ones and adds
 * customer-facing copy — catalog descriptions are written for the admin
 * picker. Pure (no I/O), so the MCP tools and tests share it.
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
    available: true,
  };
}

export function listPublicWeddingTemplates(siteUrl: string, demos: DemoWedding[]): PublicWeddingTemplate[] {
  return TEMPLATE_CATALOG.filter(isPublicWeddingTemplate).map((t) => toPublicWeddingTemplate(t, siteUrl, demos));
}

/** null for an unknown, private or non-wedding id. */
export function findPublicWeddingTemplate(id: string, siteUrl: string, demos: DemoWedding[]): PublicWeddingTemplate | null {
  const t = TEMPLATE_CATALOG.find((entry) => entry.slug === id);
  return t && isPublicWeddingTemplate(t) ? toPublicWeddingTemplate(t, siteUrl, demos) : null;
}
