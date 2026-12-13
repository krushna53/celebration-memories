import { z } from "zod";
import { ceremonies, isWeddingTheme, weddingThemes, weddingSectionText, isWeddingCaricature, isWeddingOpeningStyle, resolveWeddingOpeningStyle, sealMonogramLimit } from "@/features/client-access/wedding-fields";
import { buildMapsSearchUrl } from "@/lib/maps";
import { utcIsoToZonedInputValue, zonedInputValueToUtcIso } from "@/lib/timezone";
import type { EventRecord } from "@/types/event";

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
] as const;

export const scheduleFields = [["name","Ceremony name"],["time","Date and time"],["venue","Venue"],["details","Description"]] as const;
const text = z.string().trim().max(2000);
const scheduleEntry = z.object({ key: z.string().max(64), name: text, time: text, venue: text, details: text });
export const scheduleSchema = z.array(scheduleEntry).max(24).refine(
  (entries) => new Set(entries.map(({ key }) => key)).size === entries.length,
);
export type PreviewCeremony = z.infer<typeof scheduleEntry>;
export type PreviewDraft = { fields: Record<string, string>; schedule: PreviewCeremony[] };

function parseSchedule(input: unknown) {
  if (typeof input !== "string" || input.length > 16000) return undefined;
  try {
    const result = scheduleSchema.safeParse(JSON.parse(input));
    return result.success ? result.data : undefined;
  } catch { return undefined; }
}

export function weddingSchedule(design: Record<string, string>): PreviewCeremony[] {
  return parseSchedule(design.ceremonySchedule) ?? ceremonies.flatMap(([key, label]) => {
    if (design[`${key}Visible`] === "false") return [];
    const [name, time, venue, details] = ["Title", "Time", "Venue", "Details"].map((part) => design[`${key}${part}`] ?? "");
    return name || time || venue || details ? [{ key, name: name || label, time: time ?? "", venue: venue ?? "", details: details ?? "" }] : [];
  });
}

export function readWeddingPreview(event: EventRecord, search: Record<string, string | string[] | undefined>) {
  const design = { ...event.designConfig };
  const preview = { ...event, designConfig: design };
  const fields: Record<string, string> = {};
  function value(key: string, fallback = "", limit = 240) {
    const raw = search[key];
    return fields[key] = typeof raw === "string" && raw.length <= limit ? raw.trim() : fallback;
  }
  for (const [key] of eventPreviewFields) preview[key] = value(key, event[key] ?? "", 2000);
  for (const [key] of invitationPreviewFields) design[key] = value(key, design[key], key === "closing" || key === "gift" ? 2000 : 240);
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
