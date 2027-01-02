import { weddingPictureSlots, type WeddingPictureSlot } from "@/lib/wedding-parts";

export const PUNJABI_TEMPLATE = "punjabi-wedding";
export const PUNJABI_DEMO_SLUG = "simran-arjun-punjabi-wedding";

export { ceremonies } from "@/lib/wedding-content";

export { isWeddingTheme, weddingThemes } from "@/lib/wedding-themes";

export const weddingSectionText = [
  { key: "exploreLabel", label: "Explore button", fallback: "Explore Our Wedding Celebrations" },
  { key: "welcomeKicker", label: "Welcome introduction", fallback: "With the blessings of our families" },
  { key: "welcomeTitle", label: "Welcome heading", fallback: "Welcome to our wedding" },
  { key: "countdownTitle", label: "Countdown heading", fallback: "Counting down to the wedding" },
  { key: "scheduleTitle", label: "Ceremonies heading", fallback: "Wedding Ceremonies" },
  { key: "guestDetailsTitle", label: "Guest details heading", fallback: "For our guests" },
  { key: "venueTitle", label: "Venue heading", fallback: "Venue & directions" },
  { key: "directionsLabel", label: "Map button", fallback: "Open Google Maps" },
  { key: "dressCodeTitle", label: "Dress code heading", fallback: "Dress code" },
  { key: "giftTitle", label: "Gifts heading", fallback: "Gift preferences" },
  { key: "accommodationTitle", label: "Accommodation heading", fallback: "Accommodation" },
  { key: "travelTitle", label: "Travel heading", fallback: "Travel information" },
  { key: "storyTitle", label: "Story heading", fallback: "Our story" },
  { key: "videoTitle", label: "Wedding film heading", fallback: "Wedding film" },
  { key: "notesTitle", label: "Notes heading", fallback: "Good to know" },
] as const;

export const weddingTextFields = [
  { key: "bride", label: "Bride’s name" },
  { key: "groom", label: "Groom’s name" },
  { key: "brideParents", label: "Bride’s parents" },
  { key: "groomParents", label: "Groom’s parents" },
  { key: "hashtag", label: "Wedding hashtag" },
  { key: "blessing", label: "God’s name / blessing line" },
  { key: "heroIntro", label: "Hero invitation line" },
  { key: "coverDate", label: "Date on the cover in your own words" },
  ...weddingSectionText,
  { key: "rsvpTitle", label: "RSVP heading" },
  { key: "memoriesTitle", label: "Guest sharing heading" },
  { key: "uploadLabel", label: "Photo and video sharing link" },
  { key: "galleryLabel", label: "Gallery link" },
  { key: "displayLabel", label: "Big-screen display link" },
  { key: "accommodation", label: "Accommodation", multiline: true },
  { key: "travel", label: "Travel information", multiline: true },
  { key: "coupleStory", label: "Couple story", multiline: true },
  { key: "heroImage", label: "Hero image HTTPS URL" },
  { key: "gift", label: "Gift preferences", multiline: true },
  { key: "closing", label: "Closing invitation", multiline: true },
  { key: "shareMessage", label: "WhatsApp share message", multiline: true },
] as const;

export const weddingOptions = [
  ["countdown", "Countdown timer"],
  ["gallery", "Memories gallery link"],
  ["display", "Big-screen display link"],
  ["whatsapp", "WhatsApp sharing"],
] as const;


/**
 * Files the couple can add in the editor: stored as a "media:<bucket>/<path>" ref in design_config's `<slot>Path`,
 * shown while `<slot>` is "on". Photos travel with the form; videos, music and the design's pictures go straight to Storage (features/weddings/media-actions.ts).
 */
export const weddingFileSlots = {
  closingVideo: { kind: "video", maxMb: 50 },
  openingVideo: { kind: "video", maxMb: 50 },
  openingVideoWide: { kind: "video", maxMb: 50 },
  ownMusic: { kind: "audio", maxMb: 15 },
  // the design's own pictures, a photo per ceremony… (lib/wedding-parts.ts): chosen with the pencils on the preview
  ...Object.fromEntries(weddingPictureSlots.map((slot) => [slot, { kind: "image", maxMb: 6 }])) as Record<WeddingPictureSlot, { kind: "image"; maxMb: 6 }>,
} as const;
export type WeddingFileSlot = keyof typeof weddingFileSlots;
export const isWeddingFileSlot = (value: unknown): value is WeddingFileSlot => typeof value === "string" && Object.hasOwn(weddingFileSlots, value);

export const weddingPhotoSlots = ["venuePhoto", "closingPhoto"] as const;
export type WeddingPhotoSlot = (typeof weddingPhotoSlots)[number];
export type WeddingMediaSlot = WeddingPhotoSlot | WeddingFileSlot;
export const weddingMediaSlots = [...weddingPhotoSlots, ...(Object.keys(weddingFileSlots) as WeddingFileSlot[])] as const;

/** A photo still only in this browser: the editor passes its blob: address to the preview frame. */
export function isLocalPhotoUrl(value: unknown): value is string {
  return typeof value === "string" && value.length < 300 && /^blob:https?:\/\/[a-z0-9.:-]+\/[a-f0-9-]{36}$/i.test(value);
}

export const weddingOpeningFields = ["openingStyle", "sealMonogram", "coupleCaricature"] as const;
export const sealMonogramLimit = 12;

export const weddingEnvelopeFilms = [
  ["palace-gold", "Palace arch & gold seal"],
  ["ivory-rose", "Ivory rose envelope"],
  ["phulkari", "Phulkari & marigold envelope"],
  ["burgundy", "Candlelit burgundy envelope"],
] as const;

/** The palace fly-through that ends on a live 3D card with the couple's names (templates/PunjabiWedding/palace-3d-card.tsx). Priced on its own. */
export const PALACE_3D_OPENING = "curtain-palace-3d";

export const weddingCurtainFilms = [
  ["curtain-gold", "Palace gold curtains"],
  ["curtain-ivory", "Ivory floral curtains"],
  ["curtain-phulkari", "Phulkari & marigold curtains"],
  ["curtain-phulkari-v2", "Phulkari v2 curtains"],
  ["curtain-velvet", "Burgundy velvet curtains"],
  [PALACE_3D_OPENING, "3D palace and card"],
] as const;

type WeddingCurtainFilm = (typeof weddingCurtainFilms)[number][0];

export function isWeddingCurtainFilm(value: unknown): value is WeddingCurtainFilm {
  return weddingCurtainFilms.some(([id]) => value === id);
}

type WeddingEnvelopeFilm = (typeof weddingEnvelopeFilms)[number][0];
type WeddingOpeningStyle = "none" | "envelope" | "ribbon" | "curtain" | WeddingEnvelopeFilm | WeddingCurtainFilm;

export function isWeddingEnvelopeFilm(value: unknown): value is WeddingEnvelopeFilm {
  return weddingEnvelopeFilms.some(([id]) => value === id);
}

export function isWeddingOpeningStyle(value: unknown, curtainAvailable: boolean): value is WeddingOpeningStyle {
  return value === "none" || value === "envelope" || value === "ribbon" ||
    (curtainAvailable && (value === "curtain" || isWeddingEnvelopeFilm(value) || isWeddingCurtainFilm(value)));
}

export function resolveWeddingOpeningStyle(value: unknown, curtainAvailable: boolean): WeddingOpeningStyle {
  // a film no longer offered: it had K&A on its seal; the drawn envelope carries the couple's own initials
  if (value === "ivory-wax") return "envelope";
  return isWeddingOpeningStyle(value, curtainAvailable) ? value : curtainAvailable ? "curtain" : "none";
}

export const weddingCaricatureOptions = [
  ["theme-default", "Design default"],
  ["with-turban", "Caricature with turban"],
  ["without-turban", "Caricature without turban"],
  ["none", "No caricature"],
] as const;

export function isWeddingCaricature(value: unknown): value is (typeof weddingCaricatureOptions)[number][0] {
  return weddingCaricatureOptions.some(([option]) => value === option);
}
