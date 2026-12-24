import { weddingThemeRegistry, type WeddingThemeId } from "@/lib/wedding-themes";

/**
 * The words and pictures on the wedding designs that the editor's form has no field for. The couple change them on
 * the preview itself, with a pencil (features/wedding-preview/edit-spots.ts); the form stays as it is. They are saved
 * in design_config under the keys below, and only when they differ from the design's own.
 */
export type WeddingWord = {
  key: string;
  /** The part of the page it is on: a section of edit-spots.ts. */
  section: string;
  label: string;
  /** The design's own words; "" when it works them out itself (auto). */
  text: string;
  /** A button or heading that may not be left empty. */
  keep?: boolean;
  /** Written by the design from the dates, the opening…, until the couple write their own. */
  auto?: boolean;
  long?: boolean;
};
export type WeddingPicture = { slot: WeddingPictureSlot; section: string; label: string; /** Needs a see-through background. */ art?: boolean };

/** One layout, one set of words. */
export type WeddingKind = "shared" | "palace" | "phulkariV2" | "rajasthani" | "christian" | "maharashtrian" | "regional";
const KINDS: Record<string, WeddingKind> = {
  "palace-card": "palace", "phulkari-card": "phulkariV2", "rajasthani-card": "rajasthani", "christian-card": "christian",
  "maharashtrian-card": "maharashtrian", "regional-invite": "regional",
};
export function weddingKind(theme: string | null | undefined): WeddingKind {
  return KINDS[weddingThemeRegistry[(theme ?? "royal") as WeddingThemeId]?.composition] ?? "shared";
}

type More = Omit<WeddingWord, "key" | "section" | "label" | "text">;
const word = (key: string, section: string, label: string, text: string, more?: More): WeddingWord => ({ key, section, label, text, ...more });
const auto = (key: string, section: string, label: string, more?: More): WeddingWord => word(key, section, label, "", { auto: true, ...more });
const units = (section: string, [days, hours, minutes, seconds]: readonly [string, string, string, string]) => [
  word("wDays", section, "Countdown: days", days), word("wHours", section, "Countdown: hours", hours),
  word("wMinutes", section, "Countdown: minutes", minutes), word("wSeconds", section, "Countdown: seconds", seconds),
];
const parents = (section: string, daughter = "Daughter of", son = "Son of") => [
  word("wDaughterOf", section, "Words before the bride’s parents", daughter), word("wSonOf", section, "Words before the groom’s parents", son),
];
const hashtag = (section: string, line = "Tag your photos and be part of our story", copy = "Tap to copy") => [
  word("wTagLine", section, "Line above the hashtag", line), word("wCopy", section, "Small line on the hashtag button", copy),
];

/** The opening most designs share (opening-intro.tsx): curtains, envelopes and the couple's own video. */
const OPENING = [
  word("wOpenLine", "opening", "Small line above the names (silk curtain opening)", "Together with their families"),
  auto("wOpenButton", "opening", "Open button"),
  auto("wOpenHint", "opening", "Line under the envelope"),
  word("wSkip", "opening", "Skip button", "Skip intro", { keep: true }),
];
/** Sections a published invitation also has: the sharing links are on the preview of the couple's own one. */
const SHARING = [
  word("memoriesTitle", "share-celebration", "Guest sharing heading", "Share the celebration", { keep: true }),
  word("uploadLabel", "share-celebration", "Photo and video sharing link", "Share photos & videos", { keep: true }),
  word("galleryLabel", "share-celebration", "Gallery link", "Memories gallery", { keep: true }),
  word("displayLabel", "share-celebration", "Big-screen display link", "Big-screen display", { keep: true }),
  word("wShare", "share-celebration", "WhatsApp link", "Share on WhatsApp", { keep: true }),
  auto("shareMessage", "share-celebration", "WhatsApp message (your link is added after it)", { long: true }),
  word("rsvpTitle", "rsvp", "RSVP heading", "Will you join us?", { keep: true }),
];

const WORDS: Record<WeddingKind, readonly WeddingWord[]> = {
  shared: [
    ...units("countdown", ["days", "hours", "minutes", "seconds"]), ...parents("welcome"),
    word("wDress", "ceremonies", "Words before a ceremony’s dress code", "Dress code"),
    word("wCeremonyMap", "ceremonies", "A ceremony’s map link", "Google Maps directions", { keep: true }),
    ...hashtag("closing"), ...OPENING, ...SHARING,
  ],
  palace: [
    ...units("countdown", ["Days", "Hours", "Minutes", "Seconds"]), ...parents("welcome"),
    ...hashtag("hashtag"), ...OPENING, ...SHARING,
  ],
  phulkariV2: [
    ...units("countdown", ["Days", "Hours", "Minutes", "Seconds"]), ...parents("welcome"),
    word("wDress", "ceremonies", "Words before a ceremony’s dress code", "Dress code"),
    ...hashtag("closing"), ...OPENING, ...SHARING,
  ],
  rajasthani: [
    word("wWelcomeCall", "closing", "Welcome words (on the gate and at the end)", "Padharo Mhare Des"),
    word("wSaveDate", "countdown", "Line above the countdown heading", "SAVE THE DATE"),
    ...units("countdown", ["DAYS", "HOURS", "MINUTES", "SECONDS"]),
    word("wBride", "welcome", "Line above the bride’s name", "THE BRIDE"), word("wGroom", "welcome", "Line above the groom’s name", "THE GROOM"),
    ...parents("welcome"),
    auto("wDaysLine", "ceremonies", "Line above the ceremonies heading"),
    word("wDress", "ceremonies", "Words before a ceremony’s dress code", "Dress code:"),
    word("wGuests", "guest-details", "Line above the guest details heading", "FOR OUR GUESTS"),
    ...hashtag("closing", "TAG YOUR PHOTOS AND BE PART OF OUR STORY", "TAP TO COPY"),
    word("wOpenHint", "opening", "Button that opens the gate", "TAP THE SEAL TO OPEN", { keep: true }),
    word("wSkip", "opening", "Skip button", "SKIP INTRO", { keep: true }), ...SHARING,
  ],
  christian: [
    word("wReceptionNote", "hero", "Last line of the small card beside the invitation", "Reception to follow"),
    word("wWeDo", "countdown", "Words on the calendar", "we do!"),
    word("wSaveDate", "countdown", "Line above the countdown heading", "Save the date"),
    ...units("countdown", ["DAYS", "HOURS", "MINUTES", "SECONDS"]),
    auto("wDaysLine", "countdown", "Line under the countdown"),
    word("wDear", "welcome", "Start of the letter", "Dear family & friends,"),
    word("wBride", "welcome", "Line above the bride’s name", "The bride"), word("wGroom", "welcome", "Line above the groom’s name", "The groom"),
    ...parents("welcome"),
    word("wOrder", "ceremonies", "Line above the ceremonies heading", "Order of celebrations"),
    word("wDress", "ceremonies", "Words before a ceremony’s dress code", "Dress code:"),
    word("wGuests", "guest-details", "Line above the guest details heading", "For our guests"),
    word("wAltar", "closing", "Large words at the end", "See you at the altar"),
    ...hashtag("closing", undefined, "TAP TO COPY"),
    word("wOpenLine", "opening", "Top line inside the card", "You are invited"),
    word("wOpenRequest", "opening", "Line under the names inside the card", "request the pleasure of your company"),
    word("wOpenFaith", "opening", "Words inside the cover", "Two hearts, one faith"),
    word("wOpenHint", "opening", "Line under the card", "Tap the bow to open"),
    word("wSkip", "opening", "Skip button", "SKIP INTRO", { keep: true }), ...SHARING,
  ],
  maharashtrian: [
    word("wShubhVivah", "hero", "Large title", "Shubh Vivah"),
    word("wBefore1", "hero", "Words before the bride’s name", "Chi. Sau. Ka."), word("wBefore2", "hero", "Words before the groom’s name", "Chi."),
    word("wMuhurta", "hero", "Words above the time", "Shubh Muhurta"),
    word("wUntil", "countdown", "Line above the countdown heading", "Until the muhurta"),
    ...units("countdown", ["Days", "Hours", "Minutes", "Seconds"]),
    word("wNimantran", "welcome", "Words above the welcome", "Sasneh Nimantran"),
    word("wBride", "welcome", "Words above the bride’s name", "Vadhu"), word("wGroom", "welcome", "Words above the groom’s name", "Var"),
    ...parents("welcome"),
    word("wOrder", "ceremonies", "Words above the ceremonies heading", "Karyakram"),
    word("wMain", "ceremonies", "Badge on the wedding ceremony", "Muhurta"),
    word("wDress", "ceremonies", "Words before a ceremony’s dress code", "Dress code:"),
    word("wGuestsCall", "guest-details", "Words above the guest details", "Pahunyansathi"),
    word("wGuests", "guest-details", "Line above the guest details heading", "For our guests"),
    word("wAgrah", "closing", "Words at the top of the ending", "|| Aagrahache Nimantran ||"),
    ...hashtag("closing", undefined, "TAP TO COPY"),
    word("wChant", "opening", "Chant on the antarpat", "|| Shubh Mangal Saavdhan ||"),
    word("wOpenHint", "opening", "Button that lowers the antarpat", "LOWER THE ANTARPAT", { keep: true }),
    word("wSkip", "opening", "Skip button", "SKIP INTRO", { keep: true }), ...SHARING,
  ],
  regional: [
    word("wOpenLine", "opening", "Large line under the seal", "You're invited"), word("wOpenHint", "opening", "Small line under the seal", "Tap the seal to open"),
    auto("wSeal", "opening", "Initials on the wax seal"),
    word("wTogether", "hero", "Line above the names", "Together with their families"),
    ...parents("hero", "daughter of", "son of"),
    word("wRequest", "hero", "Line under the names", "request the pleasure of your company at their wedding"),
    word("wScroll", "hero", "Scroll line", "Scroll"),
    word("wSaveDate", "date", "Line above the date", "Save the date"), word("wPull", "date", "Date heading", "Pull to Reveal"),
    word("wDrag", "date", "Line under the scroll", "Drag the tassel down"),
    auto("wMuhurat", "date", "Name of the wedding ritual, beside its time"),
    auto("wCounting", "date", "Line above the countdown"),
    ...units("date", ["Days", "Hours", "Mins", "Secs"]),
    word("wCalendar", "date", "Calendar button", "Add to calendar", { keep: true }),
    auto("wBlessing", "marquee", "Blessing on the moving band"),
    word("wCelebrations", "ceremonies", "Line above the ceremonies heading", "The celebrations"),
    word("wFestivities", "ceremonies", "Ceremonies heading", "Wedding Festivities"),
    word("wDress", "ceremonies", "Words above a ceremony’s dress code", "Dress code"),
    word("wSwipe", "ceremonies", "Line under the ceremonies", "Swipe to see every function"),
    word("wMoments", "story", "Line above the story heading", "Moments"), word("wStory", "story", "Story heading", "Our Story"),
    ...[1, 2, 3, 4, 5, 6].map((n) => auto(`wCaption${n}`, "story", `Words under photo ${n}`)),
    word("wSwipeStory", "story", "Line under the story", "Swipe to see more"),
    word("wInvitedTo", "reception", "Line above the reception heading", "You're invited to the"),
    auto("wReception", "reception", "Reception heading"),
    word("wOnwards", "reception", "Word after the reception’s time", "onwards"),
    word("wLocation", "reach", "Line above the venue heading", "Location"), word("wReach", "reach", "Venue heading", "How to Reach"),
    word("wDirections", "reach", "Directions button", "Get directions", { keep: true }), word("wCopyAddress", "reach", "Copy button", "Copy address", { keep: true }),
    ...hashtag("hashtag"),
    word("wWithLove", "closing", "Line at the end", "With love"), auto("wFamilies", "closing", "Families at the end"),
  ],
};

const CEREMONY_PHOTOS = 24, STORY_PHOTOS = 6; // the schedule's own limit; what the story shows
export type WeddingPictureSlot = "sceneArt" | "floraArt" | "frameArt" | "envelopeArt" | "curtainArt" | (typeof ceremonyPhotoSlots)[number] | (typeof storyPhotoSlots)[number];
type Upto<N extends number, All extends number[] = []> = All["length"] extends N ? All[number] : Upto<N, [...All, All["length"]]>;
const numbered = <T extends string, N extends number>(name: T, count: N) =>
  Array.from({ length: count }, (_, i) => `${name}${i + 1}`) as `${T}${Exclude<Upto<N> | N, 0>}`[];
export const ceremonyPhotoSlots = numbered("ceremonyPhoto", CEREMONY_PHOTOS);
export const storyPhotoSlots = numbered("storyPhoto", STORY_PHOTOS);
export const weddingPictureSlots: readonly WeddingPictureSlot[] = ["sceneArt", "floraArt", "frameArt", "envelopeArt", "curtainArt", ...ceremonyPhotoSlots, ...storyPhotoSlots];

/** The design's own pictures the couple can swap (a ceremony's photo is chosen with the ceremony). */
export function weddingPictures(theme: string | null | undefined): WeddingPicture[] {
  switch (weddingKind(theme)) {
    case "shared": return [
      { slot: "sceneArt", section: "hero", label: "Background picture" },
      ...(theme === "royal" ? [{ slot: "floraArt", section: "hero", label: "Leaves in the corners", art: true } as const] : []),
    ];
    case "palace": return [{ slot: "floraArt", section: "hero", label: "Flower garlands", art: true }, { slot: "sceneArt", section: "closing", label: "Palace behind the ending" }];
    case "phulkariV2": return [{ slot: "sceneArt", section: "hero", label: "Background picture" }, { slot: "floraArt", section: "hero", label: "Flowers beside the card", art: true }];
    case "maharashtrian": return [{ slot: "sceneArt", section: "hero", label: "Picture beside the names (also behind the countdown)" }];
    case "regional": return [
      { slot: "envelopeArt", section: "opening", label: "Doors with the seal" }, { slot: "frameArt", section: "hero", label: "Frame around the names" },
      ...storyPhotoSlots.map((slot, i) => ({ slot, section: "story", label: `Story photo ${i + 1}` })),
      { slot: "curtainArt", section: "reception", label: "Curtains" },
    ];
    default: return []; // drawn by the design's own code
  }
}

/** These draw an ornament on each ceremony instead of a picture. */
export const showsCeremonyPhotos = (theme: string | null | undefined) => !["rajasthani", "christian", "maharashtrian"].includes(weddingKind(theme));

export const weddingWords = (theme: string | null | undefined) => WORDS[weddingKind(theme)];
export const weddingWordKeys = [...new Set(Object.values(WORDS).flat().map(({ key }) => key))];

/** What is saved for words the couple took off the page; "" means the design's own. */
export const NO_WORDS = "~";

/** The couple's own words for a key, "" when they removed them, undefined for the design's own. */
export function ownWords({ keep, auto: worked }: WeddingWord, saved: string | undefined): string | undefined {
  if (saved === NO_WORDS) return keep || worked ? undefined : "";
  return saved?.trim() || undefined;
}

/** The words a design shows: `say("wDays")`, or `say("wOpenButton", "Open the curtains")` for the ones it works out. */
export function wordsFor(theme: string | null | undefined, design: Record<string, string | undefined>) {
  const words = new Map([...Object.values(WORDS).flat(), ...weddingWords(theme)].map((entry) => [entry.key, entry]));
  return (key: string, worked?: string): string => {
    const entry = words.get(key);
    if (!entry) throw new Error(`No words "${key}" in lib/wedding-parts.ts`);
    return ownWords(entry, design[key]) ?? worked ?? entry.text;
  };
}
export type SayWords = ReturnType<typeof wordsFor>;
