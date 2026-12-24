import { isWeddingTheme, weddingThemes, weddingSectionText, isWeddingCaricature, isWeddingOpeningStyle, resolveWeddingOpeningStyle, sealMonogramLimit, isLocalPhotoUrl, weddingMediaSlots } from "@/features/client-access/wedding-fields";
import { buildMapsSearchUrl } from "@/lib/maps";
import { weddingThemeRegistry, type WeddingThemeId } from "@/lib/wedding-themes";
import { weddingPictureSlots, weddingWordKeys } from "@/lib/wedding-parts";
import { utcIsoToZonedInputValue, zonedInputValueToUtcIso } from "@/lib/timezone";
import type { EventRecord } from "@/types/event";
import { parseSchedule, safeWeddingUrl, weddingSchedule, type PreviewCeremony } from "@/lib/wedding-content";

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
  ["blessing", "God’s name / blessing line (optional, e.g. ॥ श्री गणेशाय नमः ॥)"],
  ["heroIntro", "Invitation line"], ["hashtag", "Wedding hashtag"],
  ["gift", "Gift preferences"], ["closing", "Closing message"],
  ["accommodation", "Accommodation"], ["travel", "Travel information"], ["coupleStory", "Couple story"],
  ["heroImage", "Hero image HTTPS URL"],
] as const;

/** Fields not every design has a place for: the editor shows them only where they do something. */
export function weddingDesignHas(theme: string | undefined) {
  const composition = weddingThemeRegistry[(theme ?? "royal") as WeddingThemeId]?.composition;
  const regional = composition === "regional-invite";
  const ownIntro = composition === "rajasthani-card" || composition === "christian-card" || composition === "maharashtrian-card";
  return { coverDate: !regional, closingPhoto: !regional, openingControls: !regional && !ownIntro, music: !ownIntro };
}

export const openingStartOptions = [["", "Wait for the guest’s tap"], ["auto", "Open by itself after 2 seconds (music starts on a tap)"]] as const;
export const afterOpeningOptions = [["", "Scroll gently through the page (stops when the guest touches it)"], ["off", "Guests scroll themselves"]] as const;

/** How the wedding date is written; the couple's own words (coverDate) win over it. */
export const dateFormatOptions = [["", "Design default"], ["long", "23 November 2026"], ["day", "Monday, 23 November 2026"], ["us", "November 23, 2026"], ["dots", "23.11.26"], ["dots-full", "23 · 11 · 2026"], ["slash", "23/11/2026"]] as const;
export const closingLayoutOptions = [["", "Centred, with soft corners"], ["bleed", "Full width"]] as const;

export function formatWeddingDate(iso: string, timezone: string, format: string | undefined): string | undefined {
  const [year = "", month = "", day = ""] = utcIsoToZonedInputValue(iso, timezone).slice(0, 10).split("-");
  if (!day) return undefined;
  const words = (locale: string, weekday?: "long") => new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday, day: "numeric", month: "long", year: "numeric" })
    .format(new Date(`${year}-${month}-${day}T00:00:00Z`));
  switch (format) {
    case "long": return words("en-GB");
    case "day": return `${words("en-GB", "long").replace(/^(\w+),? /, "$1, ")}`;
    case "us": return words("en-US");
    case "dots": return `${day}.${month}.${year.slice(2)}`;
    case "dots-full": return `${day} · ${month} · ${year}`;
    case "slash": return `${day}/${month}/${year}`;
    default: return undefined;
  }
}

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
  const oneOf = (key: string, allowed: readonly string[]) => {
    const selected = value(key, design[key]);
    fields[key] = design[key] = allowed.includes(selected) ? selected : "";
  };
  oneOf("openingStart", openingStartOptions.map(([id]) => id));
  oneOf("afterOpening", afterOpeningOptions.map(([id]) => id));
  // "" = the design's music, "off" = none; a track the platform owner set for this event is kept
  oneOf("invitationAudio", ["", "off", event.designConfig?.invitationAudio ?? ""]);
  oneOf("dateFormat", dateFormatOptions.map(([id]) => id));
  oneOf("closingLayout", closingLayoutOptions.map(([id]) => id));
  design.coverDate = value("coverDate", design.coverDate, 120);
  // Words and pictures the form has no field for: only the ones the couple changed are kept
  for (const key of weddingWordKeys) {
    if (!(key in search) && !design[key]) continue;
    const own = value(key, design[key], key === "shareMessage" ? 2000 : 240);
    if (own) design[key] = own;
    else delete design[key];
  }
  for (const slot of weddingMediaSlots) {
    if ((weddingPictureSlots as readonly string[]).includes(slot) && !(slot in search) && !design[slot]) continue;
    oneOf(slot, ["", "on"]);
    const local = search[`${slot}Local`];
    if (isLocalPhotoUrl(local)) design[`${slot}Local`] = local;
  }
  const mapBefore = design.venueMap ?? "";
  design.venueMap = value("venueMap", mapBefore, 500);
  const date = value("startAt", utcIsoToZonedInputValue(event.startAt, event.timezone), 16);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date)) {
    const iso = zonedInputValueToUtcIso(date, event.timezone);
    if (utcIsoToZonedInputValue(iso, event.timezone) === date) preview.startAt = iso;
  }
  fields.startAt = utcIsoToZonedInputValue(preview.startAt, event.timezone);
  if (preview.venueAddress !== event.venueAddress || design.venueMap !== mapBefore) {
    const place = design.venueMap || preview.venueAddress;
    // a pasted Google Maps link is used as it is; anything else is searched for
    preview.mapsUrl = place ? safeWeddingUrl(design.venueMap, true) ?? buildMapsSearchUrl(place) : null;
    preview.mapsEmbedUrl = null;
  }
  const schedule = parseSchedule(search.schedule) ?? weddingSchedule(design);
  design.ceremonySchedule = JSON.stringify(schedule);
  return { preview, draft: { fields, schedule } satisfies PreviewDraft };
}
