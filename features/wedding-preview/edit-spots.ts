import { weddingFileSlots, weddingPhotoSlots, weddingSectionText } from "@/features/client-access/wedding-fields";
import { weddingKind, weddingPictures, weddingWords, type WeddingKind } from "@/lib/wedding-parts";
import { eventPreviewFields, invitationPreviewFields, weddingDesignHas } from "./model";

/**
 * What the pencils on the wedding editor's preview open. The designs mark their texts and pictures themselves:
 * data-edit="keys" (data-edit-at="corner | below | left" says where the pencil goes), inside a ceremony's own
 * data-ceremony="n". A section's pencil opens everything of it: the fields listed here, then the words and pictures
 * only the page has (lib/wedding-parts.ts).
 *
 * Keys are the draft's fields, a word or a picture slot; "@…" is more than one field: @names, @artwork, @schedule,
 * @place (the venue search), @questions, and @name, @time… for a line of the ceremony it is in.
 * selector: the section on the page, as well as #id. opening: it lies over the page until the guest opens it.
 * bar: a button over the preview, for what has no place on the page (true), or none until one of these is filled in.
 */
export type WeddingSpot = { id: string; label: string; selector?: string; keys: readonly string[]; opening?: boolean; bar?: true | readonly string[]; barLabel?: string };

const OPENING = "dialog[open], [data-edit-section='opening'], #gate";
const HERO = ["blessing", "heroIntro", "@names", "startAt", "dateFormat", "coverDate"];
const VENUE = ["@place", "venueName", "venueAddress", "venueMap"];
const GUESTS = ["guestDetailsTitle", "venueTitle", ...VENUE, "directionsLabel", "dressCodeTitle", "dressCode", "giftTitle", "gift",
  "accommodationTitle", "accommodation", "travelTitle", "travel", "notesTitle", "additionalNotes"];

function sections(kind: WeddingKind, has: ReturnType<typeof weddingDesignHas>): WeddingSpot[] {
  const design: WeddingSpot = { id: "design", label: "Design", bar: true, keys: ["weddingTheme", "weddingPalette", "weddingTypography", "weddingDecoration"] };
  const opening: WeddingSpot = { id: "opening", label: "Opening", bar: true, opening: true, selector: OPENING, keys: ["openingStyle", "sealMonogram", "openingVideo", "openingVideoWide", "openingStart", "afterOpening"] };
  const music: WeddingSpot = { id: "music", label: "Music", bar: true, keys: ["invitationAudio", "ownMusic"] };
  const picture: WeddingSpot = { id: "picture", label: "Couple picture", bar: true, keys: ["@artwork", "heroImage"] };
  const rsvp: WeddingSpot = { id: "rsvp", label: "RSVP and film", bar: true, keys: ["@questions", "videoTitle"] };
  if (kind === "regional") return [
    design, { ...opening, selector: "#gate" }, music, picture,
    { id: "hero", label: "Names", selector: "#names", bar: ["blessing"], barLabel: "Blessing", keys: ["blessing", "@names", "groomParents", "brideParents", "@artwork"] },
    { id: "date", label: "Date and countdown", keys: ["startAt", "venueName"] },
    { id: "marquee", label: "Moving band", selector: ".marq", keys: ["@names", "startAt", "venueName"] },
    { id: "ceremonies", label: "Ceremonies", selector: "#fest", keys: ["@schedule"] },
    { id: "story", label: "Our story", bar: ["storyPhoto1", "storyPhoto2", "storyPhoto3", "storyPhoto4", "storyPhoto5", "storyPhoto6"], barLabel: "Story photos", keys: [] },
    { id: "reception", label: "Reception", keys: ["@reception"] },
    { id: "reach", label: "Venue", keys: [...VENUE, "venuePhoto"] },
    { id: "hashtag", label: "Hashtag", bar: ["hashtag"], keys: ["hashtag"] },
    { id: "closing", label: "Ending", selector: "#close", keys: ["@names"] },
    { ...rsvp, label: "RSVP" },
  ];
  const artwork = kind === "shared" || kind === "palace" || kind === "phulkariV2";
  const hero = [...HERO, ...(kind === "palace" ? ["venueName"] : [...(kind === "phulkariV2" ? [] : ["venueName", "venueAddress"]), "hashtag", "exploreLabel"]), ...(artwork ? ["@artwork"] : [])];
  return [
    design, opening, ...(has.music ? [music] : []), ...(artwork ? [picture] : []),
    { id: "hero", label: "Names and date", selector: "[data-edit-section='hero']", bar: ["blessing"], barLabel: "Blessing", keys: hero },
    { id: "countdown", label: "Countdown", keys: ["countdownTitle", "startAt"] },
    { id: "welcome", label: "Welcome", bar: ["wishMessage"], keys: [...(kind === "palace" ? [] : ["welcomeKicker"]), "welcomeTitle", "wishMessage", "@names", "brideParents", "groomParents", ...(kind === "palace" ? ["exploreLabel"] : [])] },
    { id: "ceremonies", label: "Ceremonies", keys: ["scheduleTitle", "@schedule"] },
    { id: "guest-details", label: "Guest details", bar: ["gift", "accommodation", "travel", "additionalNotes"], barLabel: "Gifts, stay and travel", keys: GUESTS },
    { id: "venue-photo", label: "Venue photo", bar: ["venuePhoto"], keys: ["venuePhoto"] },
    { id: "share-celebration", label: "Sharing links", keys: [] },
    { id: "story", label: "Our story", bar: ["coupleStory"], keys: ["storyTitle", "coupleStory"] },
    { id: "closing-video", label: "Closing video", bar: ["closingVideo"], keys: ["closingVideo", "closingLayout"] },
    { id: "closing-photo", label: "Closing photo", bar: ["closingPhoto"], keys: ["closingPhoto", "closingLayout"] },
    ...(kind === "palace" ? [{ id: "hashtag", label: "Hashtag", bar: ["hashtag"], keys: ["hashtag"] }] : []),
    { id: "closing", label: "Ending", selector: "#closing, [data-edit-section='closing']", bar: kind === "palace" ? ["closing"] : ["hashtag"], barLabel: kind === "palace" ? "Closing words" : "Hashtag",
      keys: ["closing", "@names", ...(kind === "palace" ? [] : ["hashtag"])] },
    rsvp,
  ];
}

/** The design's sections, each with all of its fields, words and pictures. */
export function weddingSpots(theme: string | undefined): WeddingSpot[] {
  const words = weddingWords(theme), pictures = weddingPictures(theme);
  return sections(weddingKind(theme), weddingDesignHas(theme)).map((spot) => ({ ...spot, keys: [
    ...spot.keys, ...pictures.filter(({ section }) => section === spot.id).map(({ slot }) => slot), ...words.filter(({ section }) => section === spot.id).map(({ key }) => key),
  ] }));
}

const LABELS: Record<string, string> = {
  "@names": "Names", "@artwork": "Couple picture", "@schedule": "Ceremonies", "@place": "Venue", "@questions": "RSVP questions", "@reception": "Reception",
  "@name": "Ceremony", "@venue": "Place", "@time": "Date and time", "@details": "Description", "@dressCode": "Dress code", "@photo": "Picture", "@mapsUrl": "Map link",
  startAt: "Wedding date", coverDate: "Date on the cover", dateFormat: "Date format", venueMap: "Map", sealMonogram: "Seal initials", venuePhoto: "Venue photo", closingPhoto: "Closing photo", closingVideo: "Closing video",
  ...Object.fromEntries([...invitationPreviewFields, ...eventPreviewFields].map(([key, label]) => [key, label.replace(/ \(.*$/, "")])),
  ...Object.fromEntries(weddingSectionText.map(({ key, label }) => [key, label])),
};

/** What a pencil's id names: a whole section ("welcome"), or a text or picture in it ("welcome/wishMessage", "ceremonies/@time#2": the third ceremony's time). */
export function weddingSpot(theme: string | undefined, id: string) {
  const [piece = "", n] = id.split("#"), cut = piece.indexOf("/");
  const section = weddingSpots(theme).find((spot) => spot.id === (cut < 0 ? piece : piece.slice(0, cut)));
  if (!section) return undefined;
  if (cut < 0) return { id, section: section.id, label: section.label, whole: true, opening: Boolean(section.opening), keys: section.keys, ceremony: undefined };
  const keys = piece.slice(cut + 1).split(" ");
  return { id, section: section.id, label: labelOf(theme, keys[0]!), whole: false, opening: Boolean(section.opening), keys, ceremony: n === undefined ? undefined : Number(n) };
}

export function labelOf(theme: string | undefined, key: string): string {
  return LABELS[key] ?? weddingWords(theme).find((entry) => entry.key === key)?.label ?? weddingPictures(theme).find(({ slot }) => slot === key)?.label ?? key;
}

/** Buttons over the preview: what has no place on the page, or nothing on it yet. */
export const barSpots = (theme: string | undefined, fields: Record<string, string>) => weddingSpots(theme)
  .filter(({ bar }) => bar === true || (bar && bar.every((key) => !fields[key]?.trim())));

/** The pencils on the page as it is now, for EditPencils.jsx. */
export function spotsOnPage(theme: string | undefined) {
  const all = weddingSpots(theme);
  return (page: Document) => all.flatMap(({ id, label, selector, opening, bar }) => {
    if (bar === true && !selector) return []; // only a button over the preview
    const element = page.querySelector<HTMLElement>(selector ?? `#${id}`);
    if (!element) return [];
    const items = new Map<string, { id: string; label: string; elements: Element[]; at?: string; within?: string; of?: string; event?: boolean }>();
    for (const one of [element, ...element.querySelectorAll<HTMLElement>("[data-edit]")]) {
      const keys = one.dataset.edit;
      if (!keys) continue;
      const ceremony = keys.startsWith("@") && Boolean(one.closest("[data-ceremony]"));
      const item = items.get(keys) ?? { id: `${id}/${keys}`, label: labelOf(theme, keys.split(" ")[0]!), elements: [], at: one.dataset.editAt, within: one.dataset.editWithin || undefined, ...(ceremony ? { of: "[data-ceremony]", event: true } : {}) };
      item.elements.push(one);
      items.set(keys, item);
    }
    return [{ id, label, element, opening, items: [...items.values()] }];
  });
}

/** Which of the draft's keys hold a file, to tell the fields apart. */
export const isPhotoSlot = (key: string) => (weddingPhotoSlots as readonly string[]).includes(key);
export const isPictureSlot = (key: string) => Object.hasOwn(weddingFileSlots, key) && weddingFileSlots[key as keyof typeof weddingFileSlots].kind === "image";
export const isMediaSlot = (key: string) => Object.hasOwn(weddingFileSlots, key) && !isPictureSlot(key);
