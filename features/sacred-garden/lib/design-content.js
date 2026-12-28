// The website maker's content (buildInvitation()) in the shape each other design needs.
import { partValues } from "./page-parts";

/** Parts of the wedding date and time, in India time (the form's dates are saved as IST). */
function when(iso) {
  const at = new Date(iso);
  const part = (options) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "Asia/Kolkata" }).format(at);
  return {
    day: part({ day: "2-digit" }), month: part({ month: "short" }).toUpperCase(), year: part({ year: "numeric" }), weekday: part({ weekday: "long" }),
    time: part({ hour: "numeric", minute: "2-digit", hour12: true }),
  };
}

/** The schedule with the day on every row (the form names a day once, above its first event). */
function eventRows(items) {
  let day = "";
  return items.map((item) => ({ ...item, day: (day = item.day || day) }));
}

const uploaded = (form) => [form.galleryPhoto1, form.galleryPhoto2, form.galleryPhoto3, form.galleryPhoto4].map((photo) => photo || "");

/** Royal Elephant: what public/invites/royal-elephant/script.js fills into the page. */
export function royalElephantContent(c, form) {
  const start = new Date(c.countdown.date), end = new Date(start.getTime() + 4 * 36e5);
  const stamp = (date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const w = partValues("royal-elephant", form);
  return {
    w,
    first: c.couple.first, second: c.couple.second,
    blessing: (c.welcome.blessing || "").replace(/॥/g, "").trim(),
    firstParents: c.couple.firstParents || "", secondParents: c.couple.secondParents || "",
    firstElders: form.groomGrandparents?.trim() || "", secondElders: form.brideGrandparents?.trim() || "",
    compliments: (form.compliments || "").split("\n").map((line) => line.trim()).filter(Boolean),
    date: { iso: c.countdown.date, ...when(c.countdown.date) },
    calendar: `https://calendar.google.com/calendar/render?${new URLSearchParams({
      action: "TEMPLATE", text: `${c.couple.first} & ${c.couple.second} — Wedding`, dates: `${stamp(start)}/${stamp(end)}`,
      location: [c.location.name, c.location.address].filter(Boolean).join(", "),
    })}`,
    music: c.music || "",
    events: eventRows(c.schedule.items).map(({ title, day, time, location }) => ({ title: title || "", day, time: time || "", place: location || "" })),
    venue: { name: c.location.name, address: c.location.address, mapEmbed: c.location.mapEmbed, directions: c.location.directions },
    hashtag: c.hashtag || "",
    welcomeTitle: (c.welcome.title || "").replace(/\n/g, " "),
    photos: uploaded(form), // empty = the design's own picture in that frame
    dress: { title: c.dressCode.title, text: c.dressCode.text || "" },
    gifts: { title: w.reGiftTitle, text: c.gifts.text || "" },
  };
}

const EVENT_ICONS = [
  ["flower", /haldi|halad|pithi|varmala|jaimala/i], ["leaf", /mehn?di|mehendi|henna/i], ["dhol", /sangeet|garba|dandiya|baraat|dance|music/i],
  ["rings", /ring|engage|roka|sagai/i], ["glass", /reception|cocktail|party|toast/i], ["plate", /dinner|lunch|bhoj|breakfast|brunch/i], ["diya", /wedding|vivah|vivaah|phera|shaadi|nikah|anand|muhurt|puja/i],
];
const eventIcon = (title) => EVENT_ICONS.find(([, words]) => words.test(title))?.[0] ?? "heart";

const CARD_PHOTOS = ["couple-moonlit-courtyard", "couple-lotus-dawn", "couple-rajasthani-gulabi", "couple-orchid-evening"].map((name) => `/art/couples/${name}.webp`);

/** Curtain Card: the shape of lib/demo-invitation.js. Only what the couple can fill in, so no sample menu, stay or phone numbers. */
export function curtainCardContent(c, form) {
  const place = (name) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, c.location.address].filter(Boolean).join(", "))}`;
  const names = `${c.couple.first} & ${c.couple.second}`;
  const parents = [c.couple.firstParents, c.couple.secondParents];
  const photos = uploaded(form).filter(Boolean);
  const w = partValues("curtain-card", form);
  return {
    groom: c.couple.first, bride: c.couple.second, blessing: c.welcome.blessing, message: "We're getting married",
    date: c.countdown.date, endDate: new Date(new Date(c.countdown.date).getTime() + 5 * 36e5).toISOString(),
    dateLabel: c.hero.date, place: c.location.address, heroImage: c.hero.photo || "/art/couples/couple-rosewood-vows.webp",
    welcome: {
      message: c.welcome.message,
      families: parents.some(Boolean) ? [{ role: w.ccGroomRole, name: c.couple.first, parents: parents[0] }, { role: w.ccBrideRole, name: c.couple.second, parents: parents[1] }] : [],
    },
    events: eventRows(c.schedule.items).map(({ title = "", day, time, location, note }) => ({
      name: title, icon: eventIcon(title), date: day || c.hero.date, time, venue: location, note, mapUrl: place(location || c.location.name),
    })),
    venue: { name: c.location.name, address: c.location.address, mapQuery: form.venueMap?.trim() || undefined, image: c.location.image },
    gallery: (photos.length ? photos : CARD_PHOTOS).map((src) => ({ src, alt: names })),
    dressCode: { title: c.dressCode.title, text: c.dressCode.text, palette: [] },
    guestInfo: c.gifts.text ? [{ icon: "gift", title: c.gifts.title, text: c.gifts.text }] : [],
    closing: { message: w.ccClosing, hashtag: c.hashtag, contacts: [] },
  };
}
