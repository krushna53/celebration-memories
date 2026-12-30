import { FORM_GROUPS } from "./invitation-form";
import { isShown, partsFor } from "./page-parts";
import { otherDesign } from "./website-designs";

/**
 * Where the website maker's pencils go on each design (EditPencils.jsx), and what each one opens: fields of the form
 * and words or pictures only the page has (page-parts.js). Every section has a pencil for all of it, and every text
 * and picture inside has a small one of its own.
 *
 * selector: the section on the page. until: the section ends where this one starts. look: what to bring into view when
 * it is not at the top of its section. opening: it lies over the page until the guest opens it.
 * bar: shown as a button (barLabel) over the preview, for what has no place on the page (true), or none until one of these fields
 * is filled in (["hashtag"]). only: with this choice in the form, as for the parts.
 * items: [selector, ...keys]; the first key names the pencil. An object at the end can add: first (one pencil, on the
 * first match), at ("corner" of a box, "below" or "left" of a text; a text has it on the right), name, within (only
 * while it can be seen inside this box), of (the larger box around it that it changes) and event (a line of one of the
 * schedule's events, `of` being the whole event: only that event is edited).
 */
const DRESS = ["dressTitle", "dress", "gifts"];
const OPENING_WORDS = ["opLine", "opButton", "opHint", "opSkip"];
// a ready opening lies over the whole page (a dialog) in the full-screen preview
const READY = { id: "ready", label: "Opening", bar: true, opening: true, selector: "dialog[open]", keys: ["openingFilm", ...OPENING_WORDS], items: [
  ["dialog [data-edit='wOpenLine']", "opLine"], ["dialog [data-edit='@names']:not([aria-hidden])", "groom", "bride"], ["dialog [data-edit='wOpenButton']", "opButton"],
  ["dialog [data-edit='wOpenHint']", "opHint"], ["dialog [data-edit='wSkip']", "opSkip", { at: "left" }],
] };
const OWN_OPENING = { bar: true, opening: true, only: ["openingFilm", ""] };
const PHOTOS = ["galleryPhoto1", "galleryPhoto2", "galleryPhoto3", "galleryPhoto4"];
const DESIGN = { id: "design", label: "Design", bar: true, keys: ["showcase"] };
const MUSIC = { id: "music", label: "Music", bar: true, items: [["button[class*='usicToggle'], button[class*='MusicToggle']", "music"]] };
const LINK = { id: "link", label: "Website link", bar: true, keys: ["slug"] };
const RSVP = { id: "rsvp", label: "RSVP", selector: "#rsvp", items: [
  ["#rsvp div:has(> h2) > p", "rsvpEyebrow"], ["#rsvp h2", "rsvpTitle"], ["#rsvp div:has(> h2) + p", "rsvpIntro"],
] };
const VISIBLE_ON_WALL = { within: ".re-strip" };
const frame = (n) => `.re-track > :nth-child(${n})`; // the first child is the rail
// a piece by its place on the artboard; the server and the browser space a style differently
const placed = (axis, at) => `:is([style*="--${axis}: ${at}px"], [style*="--${axis}:${at}px"])`;
const sg = (section, at, axis = "y") => `#sg-${section} ${placed(axis, at)}`;

const SPOTS = {
  "": [
    DESIGN,
    { id: "opening", label: "Opening", bar: true, keys: ["openingFilm", ...OPENING_WORDS, "sgTap", "introVideo", "introVideoDesktop", "autoOpen", "autoScroll"] },
    MUSIC, LINK,
    { id: "fonts", label: "Fonts", bar: true, keys: ["fontScript", "fontNames", "fontBody", "fontBodyStyle"] },
    { id: "colours", label: "Colours", bar: true, keys: ["colorAccent", "colorText", "colorBackground", "colorDetail", "colorTime", "colorButton"] },
    { id: "names", label: "Names & welcome", selector: "#sg-hero", look: "#sg-hero h1", keys: ["groom", "bride", "groomParents", "brideParents", "blessing", "heroPhoto", "welcomeTitle", "welcome"], items: [
      ["#sg-hero video", "sgHeroFilm"], ["#sg-hero img[class*='photo']", "heroPhoto"],
      ["#sg-hero p[class*='day']", "sgWeddingDay"], ["#sg-hero p[class*='date']", "coverDate", "dateFormat", "date"],
      ["#sg-hero h1", "groom", "bride"], ["#sg-hero p[class*='names']", "bride"], ["#sg-hero p[class*='parents']", "groomParents", "brideParents"],
      ["#sg-hero [class*='SgHashtag']", "hashtag"], ["#sg-hero a[href]", "sgScroll"], ["#sg-hero p[class*='blessing']", "blessing"],
      ["#sg-hero h2", "welcomeTitle"], ["#sg-hero p[class*='body']", "welcome"],
      [sg("hero", 566) + " img", "sgBouquetLeft"], [sg("hero", 547) + " img", "sgBouquetRight"], [sg("hero", 753) + " img", "sgPaperHero"],
    ] },
    { id: "date", label: "Wedding date", selector: "#sg-countdown", keys: ["date", "dateFormat", "coverDate"], items: [
      ["#sg-countdown h2", "sgCountdown"], ["#sg-countdown [role='timer'] [class*='wrap']", "date", { first: true, of: "[role='timer']", at: "left" }],
      ...["sgDays", "sgHours", "sgMinutes", "sgSeconds"].map((key, i) => [`#sg-countdown [role='timer'] > :nth-child(${i + 1}) [class*='label']`, key, { at: "below" }]),
    ] },
    { id: "schedule", label: "Schedule", selector: "#sg-schedule", keys: ["program"], items: [
      ["#sg-schedule h2", "sgSchedule"], ["#sg-schedule li > :first-child > [class*='day']", "program", { event: "day", of: "li" }], ["#sg-schedule li [class*='time']", "program", { event: "time", of: "li", at: "left" }], ["#sg-schedule li [class*='event']", "program", { event: "title", of: "li" }], ["#sg-schedule [class*='SgHashtag']", "sgHashtagSchedule", "hashtag"],
      [sg("schedule", 185) + " img", "sgRose"], [sg("schedule", 21, "x") + " img", "sgFlourishLeft"], [sg("schedule", 350, "x") + " img", "sgFlourishRight"],
      [sg("schedule", -20) + " img", "sgPaperTop"], [sg("schedule", 321) + " img", "sgPaperBottom"],
    ] },
    { id: "venue", label: "Venue", selector: "#sg-location", keys: ["venueName", "venueAddress", "venueImage"], items: [
      ["#sg-location h2", "sgLocation"], [sg("location", 81) + " img", "sgDecor", "sgPetal"], ["#sg-location p[class*='name']", "venueName"], ["#sg-location p[class*='address']", "venueAddress"],
      ["#sg-location img[class*='photo'], #sg-location img[class*='drawing']", "venueImage"],
    ] },
    { id: "map", label: "Map", selector: "#sg-map", keys: ["venueMap", "venueAddress"], items: [
      ["#sg-map [class*='inner']", "venueMap"], ["#sg-map a", "sgDirections"], [sg("map", -26) + " img", "sgOrnamentTop"], [sg("map", 328) + " img", "sgOrnamentBottom"], [sg("map", 2) + " img", "sgMapFrame"],
    ] },
    { id: "dress", label: "Dress code & gifts", bar: ["dress", "gifts"], selector: "#sg-dress-gift", keys: DRESS, items: [
      ["#sg-dress-gift [class*='flow'] > h2", "dressTitle"], ["#sg-dress-gift [class*='flow'] > p", "dress"], ["#sg-dress-gift [class*='gift'] > h2", "sgGiftTitle"], ["#sg-dress-gift [class*='gift'] > p", "gifts"],
      [sg("dress-gift", 9) + " img", "sgBouquetDress"], [sg("dress-gift", -34) + " img", "sgBouquetGift"], [sg("dress-gift", 20) + " img", "sgPaperDress"],
    ] },
    RSVP,
    { id: "hashtag", label: "Hashtag", bar: ["hashtag"], selector: "#sg-hashtag", keys: ["hashtag"], items: [["#sg-hashtag [class*='SgHashtag']", "sgHashtagRsvp", "hashtag"]] },
    { id: "closing", label: "Closing photo or video", selector: "#sg-closing", keys: ["couplePhoto", "closingVideo", "closingLayout"], items: [
      ["#sg-closing h2", "sgClosing"], ["#sg-closing p[class*='names']", "groom", "bride"], ["#sg-closing p[class*='date']", "coverDate", "dateFormat", "date"],
      ["#sg-closing [class*='SgHashtag']", "hashtag", "sgHashtagClosing"], [sg("closing", 0) + " :is(img, video)", "couplePhoto", "closingVideo", "closingLayout"],
      [sg("closing", 173) + " img", "sgFlowersClosing"], [sg("closing", 645) + " img", "sgDecor"],
    ] },
  ],
  "royal-elephant": [
    DESIGN,
    READY,
    { id: "opening", label: "Closed card", ...OWN_OPENING, selector: ".rf-stage", keys: ["blessing"], items: [
      [".rf-ganesha", "reGanesha"], [".rf-blessing", "blessing"], [".rf-lead", "reLead"], [".rf-tap span", "reTap"], [".rf-elephant", "reElephant", { first: true }], [".rf-sprig", "reSprig", { first: true }],
    ] },
    MUSIC, LINK,
    { id: "names", label: "Names", selector: ".re-hero", keys: ["groom", "bride", "blessing"], items: [
      [".re-heroPhoto", "reHeroPhoto"], [".re-heroNames", "groom", "bride"], [".re-heroBlessing", "blessing"], [".re-scrollHint span", "reScroll"],
    ] },
    { id: "families", label: "Families", selector: "#families", keys: ["groom", "bride", "groomParents", "brideParents", "groomGrandparents", "brideGrandparents"], items: [
      [".re-request", "reRequest"], [".re-withText", "reWith"],
      ...[["groom", "Son", "Grandson", 0], ["bride", "Daughter", "Granddaughter", 1]].flatMap(([who, child, grandchild]) => {
        const sheet = who === "groom" ? "#families .re-scrollWrap:nth-of-type(1) .re-sheetIn" : "#families .re-withText ~ .re-scrollWrap .re-sheetIn";
        const title = who === "groom" ? "reGroomTitle" : "reBrideTitle";
        const line = (name, whose) => `${sheet} .${name}[data-of="${whose}"]`; // written by script.js
        return [
          [`${sheet} .re-person`, who, title], [line("re-rel", "parents"), `re${child}Of`, `${who}Parents`], [line("re-parent", "parents"), `${who}Parents`],
          [line("re-rel", "elders"), `re${grandchild}Of`, `${who}Grandparents`], [line("re-parent", "elders"), `${who}Grandparents`],
        ];
      }),
    ] },
    { id: "date", label: "Wedding date", selector: ".re-dateSec", keys: ["date"], items: [
      [".re-dateRoses", "reRoses"], [".re-dateElephant.re-left", "reElephantLeft"], [".re-dateElephant.re-right", "reElephantRight"],
      ...["reDate", "reMonth", "reYear"].map((key, i) => [`.re-plaque:nth-child(${i + 1}) .re-tab`, key]), [".re-plaque b", "date"],
      [".re-revealBtn span", "reReveal"], [".re-save", "reSaveDate"], [".re-when", "date"], [".re-afterReveal .re-button span", "reCalendar"],
      ...["reDays", "reHours", "reMinutes", "reSeconds"].map((key, i) => [`.re-count > :nth-child(${i + 1}) span`, key, { at: "below" }]), [".re-count b", "date", { first: true, of: ".re-count", at: "left" }],
      [".re-dateSec", "reDateBorder", { at: "corner" }],
    ] },
    { id: "garden", label: "Garden picture", selector: ".re-pavilionSec", items: [[".re-gardenFrame img", "reGarden"]] },
    { id: "photos", label: "Photos", selector: ".re-wallSec", keys: [...PHOTOS, "welcomeTitle"], items: [
      [".re-wallSec .re-eyebrow", "reStory"], [".re-wallSec .re-title", "rePhotos"],
      ...[2, 3, 5, 6].flatMap((n, i) => [[`${frame(n)} img`, PHOTOS[i], VISIBLE_ON_WALL], [`${frame(n)} figcaption`, `reCaption${i + 1}`, VISIBLE_ON_WALL]]),
      [`${frame(4)} blockquote`, "reNote", VISIBLE_ON_WALL], [`${frame(7)} blockquote`, "welcomeTitle", VISIBLE_ON_WALL], [".re-swipe", "reSwipe", { at: "below" }],
    ] },
    { id: "schedule", label: "Celebrations", selector: "#celebrations", until: ".re-events .re-venue", keys: ["program"], items: [
      [".re-events > .re-eyebrow", "reJoinUs"], [".re-events > .re-title", "reCelebrations"], [".re-cornerL, .re-cornerR", "reCorner"],
      ...[["h3", "title"], [".re-locRow span", "location"], [".re-whenRow b", "day"], [".re-whenRow small", "time"]].map(([line, event]) => [`.re-ceremonyBody ${line}`, "program", { event, of: ".re-ceremonyBody" }]),
      ...partsFor("royal-elephant").filter((part) => part.kind).map(({ kind, key }) => [`.re-ceremony[data-kind="${kind}"] .re-cardPhoto`, key]),
    ] },
    { id: "venue", label: "Venue & map", selector: ".re-events .re-venue", keys: ["venueName", "venueAddress", "venueMap"], items: [
      [".re-venueText .re-eyebrow", "reVenue"], [".re-venueText h3", "venueName"], [".re-venueText p:last-child", "venueAddress"], [".re-venue iframe", "venueMap"], [".re-venue .pt-directions", "reDirections", { at: "left" }],
    ] },
    { id: "compliments", label: "Best compliments", bar: ["compliments"], selector: ".re-paperSec:has(.re-compliments)", keys: ["compliments"], items: [
      [".re-paperSec:has(.re-compliments) .re-noteTitle", "reCompliments"], [".re-compliments", "compliments"],
    ] },
    { id: "dress", label: "Things to note", bar: ["dress", "gifts", "hashtag"], selector: ".re-paperSec:has(.re-noteItem)", keys: [...DRESS, "hashtag"], items: [
      [".re-paperSec:has(.re-noteItem) .re-noteTitle", "reNotes"],
      ...[["dressTitle", "dress"], ["reGiftTitle", "gifts"], ["reHashtagTitle", "hashtag", "reShare"]].flatMap(([title, ...rest], i) => {
        const note = `.re-noteItem:nth-of-type(${i + 1})`;
        return [[`${note} h3`, title], [`${note} p`, ...rest]];
      }),
    ] },
    RSVP,
    { id: "closing", label: "Closing", selector: ".re-closing", items: [
      [".re-boardLabel", "reBoard", "reFlourish"], [".re-board p", "reClosing"], [".re-closingPhoto", "reClosingPhoto"],
    ] },
  ],
  "curtain-card": [
    DESIGN,
    READY,
    { id: "opening", label: "Curtain", ...OWN_OPENING, selector: "[data-phase]", keys: ["groom", "bride"], items: [
      ["[data-phase] p[class*='kicker']", "ccGettingMarried"], ["[data-phase] p[class*='names']", "groom", "bride"], ["[data-phase] button [class*='label']", "ccTapToOpen"],
    ] },
    MUSIC, LINK,
    { id: "names", label: "Names & cover photo", selector: "section:has(> a[href='#welcome'])", keys: ["groom", "bride", "blessing", "coverDate", "dateFormat", "heroPhoto"], items: [
      ...[["> img", "heroPhoto"], ["p[class*='blessing']", "blessing"], ["p[class*='message']", "ccGettingMarried"], ["h1 > :nth-child(1)", "groom"], ["h1 > :nth-child(3)", "bride"],
        ["p[class*='date']", "coverDate", "dateFormat", "date"], ["p[class*='place']", "venueAddress"], ["> a", "ccScroll"]].map(([part, ...keys]) => [`section:has(> a[href='#welcome']) ${part}`, ...keys]),
    ] },
    { id: "families", label: "Welcome & families", selector: "#welcome", keys: ["groom", "bride", "groomParents", "brideParents", "welcome"], items: [
      ["#welcome p[class*='eyebrow']", "ccWelcomeEyebrow"], ["#welcome h2", "ccWelcome"], ["#welcome p[class*='message']", "welcome"],
      ...[["groom", "ccGroomRole", 1], ["bride", "ccBrideRole", 3]].flatMap(([who, role, n]) => {
        const person = `#welcome [class*='families'] > :nth-child(${n})`;
        return [[`${person} small`, role], [`${person} h3`, who], [`${person} p`, `${who}Parents`]];
      }),
      ["div:has(> div > #welcome)", "ccVine", { at: "corner" }], ["div:has(> div > #welcome) > span:first-child", "ccCorner", { at: "corner" }],
    ] },
    { id: "date", label: "Wedding date", selector: "#save-the-date", keys: ["date"], items: [
      ["#save-the-date p[class*='eyebrow']", "ccSaveDateEyebrow"], ["#save-the-date h2", "ccSaveDate"], ["#save-the-date p[class*='subtitle']", "ccScratch"],
      ["#save-the-date [class*='face']", "date", "ccScratchReveal"], ["#save-the-date p[class*='hint']", "ccDragCard", "ccShowDate"],
      ["#save-the-date [class*='actions'] a", "ccAddGoogle"], ["#save-the-date [class*='actions'] button", "ccAddIcs"],
    ] },
    { id: "countdown", label: "Countdown", selector: "#countdown", keys: ["date"], items: [
      ["#countdown p[class*='eyebrow']", "ccCountdownEyebrow"], ["#countdown h2", "ccCountdown"], ["#countdown [class*='value']", "date", { first: true, of: "[role='timer']", at: "left" }],
      ...["ccDays", "ccHours", "ccMinutes", "ccSeconds"].map((key, i) => [`#countdown [role='timer'] > :nth-child(${i + 1}) [class*='label']`, key, { at: "below" }]),
    ] },
    { id: "schedule", label: "Celebrations", selector: "#events", keys: ["program"], items: [
      ["#events p[class*='eyebrow']", "ccJoinUs"], ["#events h2", "ccCelebrations"], ...[["h3", "title"], ["li[class*='date']", "day"], ["li:nth-child(2)", "time"], ["li:nth-child(3)", "location"], ["p[class*='note']", "note"]].map(([line, event]) => [`#events article ${line}`, "program", { event, of: "article" }]), ["#events article a", "ccGetDirections"],
    ] },
    { id: "venue", label: "Venue & map", selector: "#venue", keys: ["venueName", "venueAddress", "venueMap", "venueImage"], items: [
      ["#venue p[class*='eyebrow']", "ccWhere"], ["#venue h2", "ccVenue"], ["#venue img", "venueImage"], ["#venue p[class*='label']", "ccVenueLabel"], ["#venue h3", "venueName"], ["#venue p[class*='address']", "venueAddress"],
      ["#venue [class*='actions'] a", "ccViewMap"], ["#venue [class*='mapWrap']", "venueMap"],
    ] },
    { id: "photos", label: "Photos", selector: "#gallery", keys: PHOTOS, items: [
      ["#gallery p[class*='eyebrow']", "ccMoments"], ["#gallery h2", "ccGallery"], ["#gallery [role='region']", ...PHOTOS, { at: "corner", name: "Photos" }],
    ] },
    { id: "dress", label: "Dress code", bar: ["dress"], selector: "#dress-code", keys: ["dressTitle", "dress"], items: [
      ["#dress-code p[class*='eyebrow']", "ccDressEyebrow"], ["#dress-code h2", "dressTitle"], ["#dress-code [class*='card'] p", "dress"],
    ] },
    { id: "gifts", label: "Gifts", bar: ["gifts"], selector: "#guest-info", keys: ["gifts"], items: [
      ["#guest-info p[class*='eyebrow']", "ccGuestEyebrow"], ["#guest-info h2", "ccGuestInfo"], ["#guest-info article h3", "ccGiftTitle"], ["#guest-info article p", "gifts"],
    ] },
    RSVP,
    { id: "closing", label: "Thank you", bar: ["hashtag"], barLabel: "Hashtag", selector: "#thank-you", keys: ["hashtag"], items: [
      ["#thank-you p[class*='message']", "ccClosing"], ["#thank-you p[class*='thanks']", "ccThanks"], ["#thank-you p[class*='names']", "groom", "bride"], ["#thank-you p[class*='tag']", "hashtag"],
    ] },
  ],
};

const LINES = { title: "Event", day: "Day", time: "Time", location: "Location", note: "Note" }; // of one event
const FIELDS = new Map(FORM_GROUPS.flatMap((group) => group.fields).map(([key, label]) => [key, label.replace(/ \(.*$/, "")]));

function complete({ keys = [], items = [], ...spot }, showcase) {
  const labels = new Map([...FIELDS, ...partsFor(showcase).map(({ key, label }) => [key, label])]);
  const pieces = items.map(([selector, ...rest], i) => {
    const more = typeof rest.at(-1) === "object" ? rest.pop() : {};
    return { id: `${spot.id}/${i}`, section: spot.id, label: more.name ?? LINES[more.event] ?? labels.get(rest[0]) ?? rest[0], selector, keys: rest, ...more };
  });
  return { ...spot, keys: [...new Set([...keys, ...pieces.flatMap((piece) => piece.keys)])], items: pieces };
}
const ALL = Object.fromEntries(Object.entries(SPOTS).map(([showcase, spots]) => [showcase, spots.map((spot) => complete(spot, showcase))]));

export const editSpots = (showcase) => ALL[otherDesign(showcase) ? showcase : ""];

/** The section, or the one text or picture in it, that a pencil's id names ("schedule/2#4": `n` is the fifth of them). */
export function spotById(showcase, id) {
  const [piece, n] = id.split("#"), spot = editSpots(showcase).find((one) => one.id === piece.split("/")[0]);
  if (!piece.includes("/")) return spot;
  const item = spot?.items.find((one) => one.id === piece);
  return item && { ...item, id, n: Number(n ?? 0) };
}

/** The sections to offer as buttons over the preview: those with no place on the page, or nothing on it yet. */
export const barSpots = (showcase, form) => editSpots(showcase)
  .filter((spot) => isShown(spot, form)).filter(({ bar }) => bar === true || (bar && bar.every((key) => !form[key]?.trim())));
