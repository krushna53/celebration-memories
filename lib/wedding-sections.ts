import { normalizeSectionConfig, type SectionConfigItem, type SectionKey } from "@/lib/section-registry";

/**
 * The events.section_config sections a wedding page (templates/PunjabiWedding) actually has, in the order it shows
 * them: countdown, welcome & families (invitation), ceremony schedule (timeline), guest details (eventDetails),
 * RSVP, the photo-sharing links (shareWishes), gallery and memory wall. The wedding page keeps that fixed order, so
 * Homepage Sections only offers these to weddings, as show/hide without drag-to-reorder.
 */
export const WEDDING_SECTION_KEYS = [
  "countdown", "invitation", "timeline", "eventDetails", "rsvp", "shareWishes", "gallery", "memoryWall",
] as const satisfies readonly SectionKey[];

/** The sections the couple has hidden; an event that never changed its sections hides none. */
export function hiddenWeddingSections(config: SectionConfigItem[] | null | undefined): Set<SectionKey> {
  return new Set(normalizeSectionConfig(config).filter((item) => !item.visible).map((item) => item.key));
}
