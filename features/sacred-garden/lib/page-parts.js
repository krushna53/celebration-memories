import { STRINGS } from "@/features/sacred-garden/components/i18n-strings";
import { DRAWN, WITH_BUTTON } from "./openings";
import { otherDesign } from "./website-designs";

/**
 * The words and pictures on each design that the maker's form has no field for. The couple change them on the page
 * itself, with a pencil (edit-spots.js); the form stays as it is. They are saved next to the form's fields
 * (design.ts), under the keys below, and only when they differ from the design's own.
 *
 * value: the design's own text or file. keep: a button or label that may not be left empty.
 * only: it shows with this choice in the form ([field, one or more values]).
 * art: a decoration that needs a see-through background (kept when a PNG is uploaded).
 */
const words = (key, label, value, more) => ({ key, label, type: value.length > 60 || value.includes("\n") ? "textarea" : "text", value, ...more });
const picture = (key, label, value, more) => ({ key, label, type: "image", value, ...more });
const art = (key, label, value, more) => picture(key, label, value, { art: true, ...more });

// the site's own RSVP section, as it reads on a published website
const RSVP = [
  words("rsvpEyebrow", "Small line above the RSVP heading", "Kindly Respond"),
  words("rsvpTitle", "RSVP heading", "Will you be joining us?", { keep: true }),
  words("rsvpIntro", "RSVP text", "One quick reply — say yes and confirm with Google. Got a personal invitation link? Use that one instead."),
];
// an opening chosen in place of the design's own (openings.js); empty words suit themselves to that opening
const OPENING = [
  words("opLine", "Small line above the names", "Together with their families", { only: ["openingFilm", "curtain"] }),
  words("opButton", "Open button (empty: Open the curtains, Open the envelope…)", "", { only: ["openingFilm", ...WITH_BUTTON] }),
  words("opHint", "Line under the envelope (empty: Tap the seal to open…)", "", { only: ["openingFilm", ...DRAWN] }),
  words("opSkip", "Skip button", "Skip intro", { keep: true, only: ["openingFilm", ...WITH_BUTTON, ...DRAWN] }),
];
const counter = (prefix) => ["Days", "Hours", "Minutes", "Seconds"].map((unit) => words(`${prefix}${unit}`, `Countdown: ${unit.toLowerCase()}`, unit));

const SG = "/invite-art/sacred/";
const RE = "/invites/royal-elephant/assets/";
// Curtain Card's own words live with their translations; `t` is their name there
const card = (t, label, more) => words(`cc${t[0].toUpperCase()}${t.slice(1)}`, label, STRINGS.en[t], { t, ...more });

export const PAGE_PARTS = {
  // slot: its name in SG_ART (components/garden/assets.js)
  "": [
    ...OPENING,
    words("sgTap", "Words on the envelope", "Tap to open", { keep: true, only: ["openingFilm", ""] }),
    words("sgWeddingDay", "Line above the date", "Wedding Day"),
    words("sgScroll", "Scroll line", "Scroll down"),
    { key: "sgHeroFilm", label: "Film behind the names", type: "video", value: `${SG}hero-swans.mp4` },
    art("sgBouquetLeft", "Left bouquet", `${SG}bouquet-hero-left.webp`, { slot: "bouquetHeroLeft" }),
    art("sgBouquetRight", "Right bouquet", `${SG}bouquet-hero-right.webp`, { slot: "bouquetHeroRight" }),
    art("sgPaperHero", "Paper behind the welcome", `${SG}paper-hero.webp`, { slot: "paperHero" }),
    words("sgCountdown", "Countdown heading", "The Celebration Begins In"), ...counter("sg"),
    words("sgSchedule", "Schedule heading", "Schedule of Events"),
    words("sgHashtagSchedule", "Line before the hashtag in the schedule", "Dance with us, post with"),
    art("sgFlourishLeft", "Left flourish", `${SG}flourish-left.webp`, { slot: "flourishLeft" }),
    art("sgFlourishRight", "Right flourish", `${SG}flourish-right.webp`, { slot: "flourishRight" }),
    art("sgRose", "Rose on the schedule line", `${SG}rose.webp`, { slot: "rose" }),
    art("sgPaperTop", "Top of the schedule paper", `${SG}paper-top.webp`, { slot: "paperTop" }),
    art("sgPaperBottom", "Bottom of the schedule paper", `${SG}paper-bottom.webp`, { slot: "paperBottom" }),
    words("sgLocation", "Location heading", "Location"),
    art("sgDecor", "Small ornament", `${SG}decor.webp`, { slot: "decor" }),
    art("sgPetal", "Falling petals", `${SG}petal-1.webp`, { slot: "petals" }),
    words("sgDirections", "Directions button", "Get Directions", { keep: true }),
    art("sgMapFrame", "Frame around the map", `${SG}map-frame.svg`, { slot: "mapFrame" }),
    art("sgOrnamentTop", "Ornament above the map", `${SG}ornament-top.webp`, { slot: "ornamentTop" }),
    art("sgOrnamentBottom", "Ornament below the map", `${SG}ornament-bottom.webp`, { slot: "ornamentBottom" }),
    words("sgGiftTitle", "Gift heading", "Gift Preference"),
    art("sgBouquetDress", "Large bouquet", `${SG}bouquet-dress.webp`, { slot: "bouquetDress" }),
    art("sgBouquetGift", "Small bouquet", `${SG}bouquet-dress-small.webp`, { slot: "bouquetDressSmall" }),
    art("sgPaperDress", "Paper behind the dress code", `${SG}paper-dress.webp`, { slot: "paperDress" }),
    ...RSVP,
    words("sgHashtagRsvp", "Line before the hashtag", "Share every moment with"),
    words("sgClosing", "Closing heading", "Hope to see you there!"),
    words("sgHashtagClosing", "Line before the hashtag at the end", "Tag your photos and be part of our story", { only: ["closingLayout", "bleed"] }),
    art("sgFlowersClosing", "Flowers at the bottom", `${SG}flowers-closing.webp`, { slot: "flowersClosing" }),
  ],
  "royal-elephant": [
    ...OPENING,
    words("reLead", "Words on the closed card", "we cordially invite you to grace the auspicious occasion of the marriage of…"),
    words("reTap", "Button on the closed card", "Tap to open", { keep: true }),
    art("reGanesha", "Picture on the card (Ganesha)", `${RE}ganesha.svg`),
    art("reElephant", "Elephants on the closed card", `${RE}elephant.svg`),
    art("reSprig", "Flower sprigs on the closed card", `${RE}sprig.svg`),
    words("reScroll", "Scroll line", "Scroll"),
    picture("reHeroPhoto", "Picture behind the names", `${RE}mandap-courtyard.webp`),
    words("reRequest", "Invitation lines", "With the blessings of the Almighty and our elders,\nwe joyfully invite you to the wedding of"),
    words("reGroomTitle", "Before the groom's name", "Chi."),
    words("reBrideTitle", "Before the bride's name", "Kum."),
    words("reSonOf", "Line above the groom's parents", "Son of"),
    words("reDaughterOf", "Line above the bride's parents", "Daughter of"),
    words("reGrandsonOf", "Line above the groom's grandparents", "Grandson of"),
    words("reGranddaughterOf", "Line above the bride's grandparents", "Granddaughter of"),
    words("reWith", "Word between the two families", "with"),
    words("reDate", "Label over the day", "Date"),
    words("reMonth", "Label over the month", "Month"),
    words("reYear", "Label over the year", "Year"),
    words("reReveal", "Reveal button", "Reveal the Date", { keep: true }),
    words("reSaveDate", "Line under the date", "Save the Date"),
    words("reCalendar", "Calendar button", "Add to calendar", { keep: true }), ...counter("re"),
    art("reRoses", "Roses above the date", `${RE}date-roses.webp`),
    art("reElephantLeft", "Elephant on the left", `${RE}elephant-save-date-left-clean.png`),
    art("reElephantRight", "Elephant on the right", `${RE}elephant-save-date-right-clean.png`),
    art("reDateBorder", "Border above and below the date", `${RE}date-border.png`),
    picture("reGarden", "Garden picture", `${RE}fountain-garden.webp`),
    words("reStory", "Small line above the photos", "Our story"),
    words("rePhotos", "Photos heading", "A few of our favourite moments"),
    words("reCaption1", "Words under photo 1", "#howitstarted"),
    words("reCaption2", "Words under photo 2", "#adventures"),
    words("reCaption3", "Words under photo 3", "#together"),
    words("reCaption4", "Words under photo 4", "#forever"),
    words("reNote", "Note between the photos", "Some stories begin with grand gestures. Ours started with a simple conversation."),
    words("reSwipe", "Line under the photos", "Swipe to see more"),
    words("reJoinUs", "Small line above the celebrations", "Join us for"),
    words("reCelebrations", "Celebrations heading", "The Celebrations"),
    art("reCorner", "Corner flowers", `${RE}ceremonies/corner.webp`),
    // kind: which events show it (script.js reads it from the event's name)
    ...[["ring", "ring ceremony"], ["mehendi", "mehendi"], ["haldi", "haldi"], ["sangeet", "sangeet"], ["vivaah", "wedding"], ["reception", "reception"]]
      .map(([kind, name]) => picture(`reArt${kind[0].toUpperCase()}${kind.slice(1)}`, `Picture for the ${name}`, `${RE}ceremonies/${kind}.webp`, { kind })),
    words("reVenue", "Small line above the venue", "The venue"),
    words("reDirections", "Directions button", "Get directions ↗", { keep: true }),
    words("reCompliments", "Best compliments heading", "With Best Compliments From:"),
    words("reNotes", "Notes heading", "Things to Note"),
    words("reGiftTitle", "Gift heading", "Gift Preference"),
    words("reHashtagTitle", "Hashtag heading", "Hashtag"),
    words("reShare", "Line before the hashtag", "Share your pictures with"),
    ...RSVP,
    words("reBoard", "Small line on the closing board", "Save the Date"),
    words("reClosing", "Closing line", "Your Presence Means the World to Us"),
    art("reFlourish", "Flourish beside the small line", `${RE}save-date-flourish.svg`),
    picture("reClosingPhoto", "Closing picture", `${RE}mandap-courtyard.webp`),
  ],
  "curtain-card": [
    ...OPENING,
    card("tapToOpen", "Button on the curtain", { keep: true }),
    card("gettingMarried", "Line above the names"),
    card("scroll", "Scroll line"),
    card("welcomeEyebrow", "Small line above the welcome"), card("welcome", "Welcome heading"),
    words("ccGroomRole", "Above the groom's name", "The Groom"), words("ccBrideRole", "Above the bride's name", "The Bride"),
    card("saveDateEyebrow", "Small line above the date"), card("saveDate", "Date heading"), card("scratch", "Line above the scratch card"),
    card("scratchReveal", "Words on the scratch card"), card("dragCard", "Line under the scratch card"), card("showDate", "Link under the scratch card", { keep: true }),
    card("addGoogle", "Google Calendar button", { keep: true }), card("addIcs", "Apple / Outlook button", { keep: true }),
    card("countdownEyebrow", "Small line above the countdown"), card("countdown", "Countdown heading"),
    ...["days", "hours", "minutes", "seconds"].map((unit) => card(unit, `Countdown: ${unit}`)),
    card("joinUs", "Small line above the celebrations"), card("celebrations", "Celebrations heading"), card("getDirections", "Directions link on each event", { keep: true }),
    card("where", "Small line above the venue"), card("venue", "Venue heading"), card("venueLabel", "Line above the venue's name"), card("viewMap", "Map button", { keep: true }),
    card("moments", "Small line above the photos"), card("gallery", "Photos heading"),
    card("dressEyebrow", "Small line above the dress code"),
    card("guestEyebrow", "Small line above the guest information"), card("guestInfo", "Guest information heading"), card("giftTitle", "Gift heading"),
    ...RSVP,
    words("ccClosing", "Closing message", "Your love, laughter and blessings mean the world to us. We can't wait to celebrate with you."),
    card("thanks", "Thank-you line"),
    art("ccVine", "Vines down both sides", "/invite-art/vine.svg"),
    art("ccCorner", "Corner flowers", "/invite-art/corner.svg"),
  ],
};

export const partsFor = (showcase) => PAGE_PARTS[otherDesign(showcase) ? showcase : ""];
export const isChanged = ({ type, value }, saved) => saved !== undefined && saved !== value && (saved !== "" || type === "text" || type === "textarea");

/** Whether the couple's choices in the form leave this part on the page. */
export const isShown = ({ only: [field, ...values] = [] }, form) => !field || values.includes(form[field] ?? "");

/** What a design shows for each of its parts: { key: the couple's own, else the design's }. */
export const partValues = (showcase, form = {}) => Object.fromEntries(partsFor(showcase).map((part) => {
  const own = isChanged(part, form[part.key]) ? form[part.key] : part.value;
  return [part.key, part.keep ? own.trim() || part.value : own];
}));

/** Only the couple's own: { [part[by]]: value }, for parts that have `by` ("key", "slot", "t"). */
export const changedParts = (showcase, form = {}, by = "key") => Object.fromEntries(partsFor(showcase)
  .filter((part) => part[by] && isChanged(part, form[part.key]) && !(part.keep && !form[part.key].trim()))
  .map((part) => [part[by], form[part.key]]));

/** The words on a chosen opening, as OpeningIntro takes them. */
export function openingWords(form) {
  const { opLine: line, opButton: button, opHint: hint, opSkip: skip } = partValues("", form);
  return { line, button, hint, skip };
}

/** The RSVP section's words the couple changed (features/rsvp/rsvp-words.tsx). */
export function rsvpWords(form) {
  const { rsvpEyebrow: eyebrow, rsvpTitle: title, rsvpIntro: intro } = changedParts("", form);
  return { eyebrow, title, intro };
}

/** A picture's address inside a CSS variable. */
export const cssUrl = (address) => `url("${address.replace(/["\\\n]/g, encodeURIComponent)}")`;
