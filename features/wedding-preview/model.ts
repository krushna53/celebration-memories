import { isWeddingTheme, weddingThemes, weddingSectionText, isWeddingCaricature, isWeddingOpeningStyle, resolveWeddingOpeningStyle, sealMonogramLimit } from "@/features/client-access/wedding-fields";
import { buildMapsSearchUrl } from "@/lib/maps";
import { utcIsoToZonedInputValue, zonedInputValueToUtcIso } from "@/lib/timezone";
import type { EventRecord } from "@/types/event";
import { parseSchedule, weddingSchedule, type PreviewCeremony } from "@/lib/wedding-content";

export const themes = weddingThemes;

export const appearanceFields = [
  ["weddingPalette", "Palette", [["default", "Design default"], ["beige", "Warm blush beige"], ["marigold", "Marigold gold"]]],
  ["weddingTypography", "Headings", [["default", "Classic serif"], ["sans", "Modern sans serif"], ["book", "Book serif"]]],
  ["weddingDecoration", "Decoration", [["default", "Design default"], ["florals", "Flower garlands"], ["simple", "Minimal"]]],
] as const;

export const eventPreviewFields = [
  ["venueName", "Venue name"], ["venueAddress", "Venue address"],
  ["wishMessage", "Welcome message"], ["dressCode", "Dress code"], ["additionalNotes", "Guest notes"],
] as const;

export const invitationPreviewFields = [
  ["bride", "Bride’s name"], ["groom", "Groom’s name"],
  ["brideParents", "Bride’s parents"], ["groomParents", "Groom’s parents"],
  ["heroIntro", "Invitation line"], ["hashtag", "Wedding hashtag"],
  ["gift", "Gift preferences"], ["closing", "Closing message"],
  ["accommodation", "Accommodation"], ["travel", "Travel information"], ["coupleStory", "Couple story"],
  ["heroImage", "Hero image HTTPS URL"],
] as const;

export type PreviewDraft = { fields: Record<string, string>; schedule: PreviewCeremony[] };

export function readWeddingPreview(event: EventRecord, search: Record<string, string | string[] | undefined>) {
  const design = { ...event.designConfig };
  const preview = { ...event, designConfig: design };
  const fields: Record<string, string> = {};
  function value(key: string, fallback = "", limit = 240) {
    const raw = search[key];
    return fields[key] = typeof raw === "string" && raw.length <= limit ? raw.trim() : fallback;
  }
  for (const [key] of eventPreviewFields) preview[key] = value(key, event[key] ?? "", 2000);
  for (const [key] of invitationPreviewFields) design[key] = value(key, design[key], ["closing", "gift", "accommodation", "travel", "coupleStory", "heroImage"].includes(key) ? 2000 : 240);
  design.openingStyle = resolveWeddingOpeningStyle(value("openingStyle", design.openingStyle), true);
  if (!isWeddingOpeningStyle(fields.openingStyle, true)) fields.openingStyle = design.openingStyle;
  const art = value("coupleCaricature", design.coupleCaricature);
  fields.coupleCaricature = design.coupleCaricature = isWeddingCaricature(art) ? art : "theme-default";
  design.sealMonogram = value("sealMonogram", design.sealMonogram, sealMonogramLimit);
  for (const { key, fallback } of weddingSectionText) design[key] = value(key, design[key] || fallback);
  const theme = value("weddingTheme", design.weddingTheme);
  fields.weddingTheme = design.weddingTheme = isWeddingTheme(theme) ? theme : "royal";
  for (const [key,, options] of appearanceFields) {
    const selected = value(key, design[key]);
    fields[key] = design[key] = options.some(([id]) => id === selected) ? selected : "default";
  }
  const date = value("startAt", utcIsoToZonedInputValue(event.startAt, event.timezone), 16);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date)) {
    const iso = zonedInputValueToUtcIso(date, event.timezone);
    if (utcIsoToZonedInputValue(iso, event.timezone) === date) preview.startAt = iso;
  }
  fields.startAt = utcIsoToZonedInputValue(preview.startAt, event.timezone);
  if (preview.venueAddress !== event.venueAddress) {
    preview.mapsUrl = preview.venueAddress ? buildMapsSearchUrl(preview.venueAddress) : null;
    preview.mapsEmbedUrl = null;
  }
  const schedule = parseSchedule(search.schedule) ?? weddingSchedule(design);
  design.ceremonySchedule = JSON.stringify(schedule);
  return { preview, draft: { fields, schedule } satisfies PreviewDraft };
}
