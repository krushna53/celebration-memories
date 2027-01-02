import { z } from "zod";

/**
 * AI 3D wedding reels: ready-made films without any words in them. A couple's
 * details are drawn on top (features/ai-wedding-reels/draw-reel.ts), so one
 * film serves every couple and nothing is generated per order.
 *
 * To add a reel: put its clips (<id>.mp4, 24 fps, at least 9 seconds, with a
 * matching <id>.jpg) in public/ai-wedding-reels and add one entry to REELS.
 */
export const REEL_PRICE_PAISE = 99_900;
export const reelPriceLabel = `₹${(REEL_PRICE_PAISE / 100).toLocaleString("en-IN")}`;
/** How long the details stay editable after paying. Downloading has no limit. */
export const REEL_EDIT_DAYS = 30;
export const reelsHref = "/ai-wedding-reels";
export const reelHref = (slug: string) => `${reelsHref}/${slug}`;
export const reelOrderHref = (token: string) => `${reelsHref}/order/${token}`;

export type ReelLang = "en" | "hi";
/** Room for words: which end of the picture is empty, and which colour reads on it. */
type Space = { at: "top" | "bottom"; text: "light" | "dark" };

export interface ReelScene {
  /** Clip file name, and the key of its details. */
  id: string;
  kind: "couple" | "function";
  /** Shown above the scene's fields in the editor. */
  label: string;
  optional?: boolean;
  /** Two lines of the couple's own words instead of a function. */
  message?: boolean;
  space: Space;
}

export interface ReelSceneDetails {
  on: boolean;
  title: string;
  date: string;
  time: string;
  venue: string;
  note: string;
}

export interface ReelDetails {
  lang: ReelLang;
  music: boolean;
  first: string;
  joiner: string;
  second: string;
  intro: string;
  families: string;
  date: string;
  time: string;
  city: string;
  venue: string;
  closing: string;
  contact: string;
  scenes: Record<string, ReelSceneDetails>;
}

export interface Reel {
  slug: string;
  place: string;
  title: string;
  summary: string;
  look: "Storybook" | "3D";
  /** Closing card: background, line colour, text. */
  card: { paper: string; line: string; ink: string };
  petals: string[];
  scenes: ReelScene[];
  sample: Record<ReelLang, ReelDetails>;
}

const top = (text: Space["text"]): Space => ({ at: "top", text });
const bottom = (text: Space["text"]): Space => ({ at: "bottom", text });

interface SampleText { first: string; second: string; city: string; venue: string; families: string; functions: Record<string, { title: string; venue?: string; note?: string }> }

const WORDS: Record<ReelLang, Pick<ReelDetails, "joiner" | "intro" | "closing">> = {
  en: { joiner: "weds", intro: "You are warmly invited to the wedding of", closing: "We look forward to celebrating with you" },
  hi: { joiner: "संग", intro: "आप सादर आमंत्रित हैं", closing: "आपके आने की प्रतीक्षा रहेगी" },
};

function samples(scenes: ReelScene[], when: { date: string; time: string; functions: Record<string, [date: string, time: string]> }, text: Record<ReelLang, SampleText>): Reel["sample"] {
  const build = (lang: ReelLang): ReelDetails => ({
    lang, music: true, ...WORDS[lang], contact: "",
    first: text[lang].first, second: text[lang].second, city: text[lang].city, venue: text[lang].venue, families: text[lang].families,
    date: when.date, time: when.time,
    scenes: Object.fromEntries(scenes.filter((s) => s.kind === "function").map((s) => {
      const words = text[lang].functions[s.id];
      const [date, time] = when.functions[s.id] ?? ["", ""];
      return [s.id, { on: true, title: words?.title ?? s.label, date, time, venue: words?.venue ?? "", note: words?.note ?? "" }];
    })),
  });
  return { en: build("en"), hi: build("hi") };
}

const couple = (id: string, text: Space["text"]): ReelScene => ({ id, kind: "couple", label: "The couple", space: top(text) });
const fn = (id: string, label: string, space: Space, optional = false): ReelScene => ({ id, kind: "function", label, space, optional });

const UDAIPUR = [
  couple("udaipur-couple", "dark"),
  fn("udaipur-mehndi", "Mehndi", bottom("dark"), true),
  fn("udaipur-haldi", "Haldi", bottom("dark"), true),
  fn("udaipur-sangeet", "Sangeet", top("light"), true),
  fn("udaipur-wedding", "Wedding", top("dark")),
  { ...fn("udaipur-night", "Your message", top("light"), true), message: true },
];
const JAIPUR = [couple("jaipur-1", "dark"), fn("jaipur-2", "Haldi", top("dark"))];
const KERALA = [couple("kerala-1", "dark"), fn("kerala-2", "Wedding", top("light"))];
const GOA = [couple("goa-1", "light"), fn("goa-2", "Beach party", top("light"))];
const KASHMIR = [couple("kashmir-1", "dark"), fn("kashmir-2", "Mehndi", top("light"))];
const PUNJAB = [couple("punjab-1", "light"), fn("punjab-2", "Sangeet", top("light"))];
// The couple stand close to the camera, so their words go below their faces.
const KOLKATA = [{ ...couple("kolkata-1", "light"), space: bottom("light") }, fn("kolkata-2", "Wedding", top("light"))];
const TAMIL = [couple("tamil-1", "dark"), fn("tamil-2", "Wedding", top("dark"))];
const PUNE = [couple("pune-1", "dark"), fn("pune-2", "Wedding", top("light"))];
const KUTCH = [couple("kutch-1", "dark"), fn("kutch-2", "Garba night", top("light"))];
const HYDERABAD = [couple("hyderabad-1", "light"), fn("hyderabad-2", "Nikah", top("light"))];

/** The sample first. All couples, families and venues are made up. */
export const REELS: readonly Reel[] = [
  {
    slug: "udaipur-lake-palace", place: "Udaipur, Rajasthan", title: "Udaipur Lake Palace", look: "Storybook",
    summary: "A painted storybook film by the lake, with mehndi, haldi, sangeet, the wedding and a night of diyas.",
    card: { paper: "#fbf1de", line: "#b98a3b", ink: "#5b0f22" }, petals: ["#c62f4a", "#f0a12e", "#f7d9c4"], scenes: UDAIPUR,
    sample: samples(UDAIPUR, { date: "2027-02-14", time: "18:30", functions: { "udaipur-mehndi": ["2027-02-12", "16:00"], "udaipur-haldi": ["2027-02-13", "10:00"], "udaipur-sangeet": ["2027-02-13", "19:30"], "udaipur-wedding": ["2027-02-14", "18:30"] } }, {
      en: { first: "Meera", second: "Aarav", city: "Udaipur", venue: "Kamal Mahal, Lake Road, Udaipur", families: "With love, the Rathore and Mehta families", functions: {
        "udaipur-mehndi": { title: "Mehndi", venue: "Garden Terrace", note: "Wear something green" }, "udaipur-haldi": { title: "Haldi", venue: "Kamal Courtyard", note: "Wear yellow" },
        "udaipur-sangeet": { title: "Sangeet", venue: "Lakeside Deck", note: "Bring your dancing shoes" }, "udaipur-wedding": { title: "Wedding", venue: "Kamal Mahal" },
        "udaipur-night": { title: "A thousand lights", note: "and the brightest will be your blessings" } } },
      hi: { first: "मीरा", second: "आरव", city: "उदयपुर", venue: "कमल महल, लेक रोड, उदयपुर", families: "सप्रेम, राठौड़ एवं मेहता परिवार", functions: {
        "udaipur-mehndi": { title: "मेहंदी", venue: "गार्डन टेरेस", note: "पहनावा: हरा" }, "udaipur-haldi": { title: "हल्दी", venue: "कमल आँगन", note: "पहनावा: पीला" },
        "udaipur-sangeet": { title: "संगीत", venue: "झील किनारे", note: "नाचने के लिए तैयार रहें" }, "udaipur-wedding": { title: "शुभ विवाह", venue: "कमल महल" },
        "udaipur-night": { title: "हज़ारों दीये", note: "और सबसे उजला आपका आशीर्वाद" } } },
    }),
  },
  {
    slug: "jaipur-hawa-mahal", place: "Jaipur, Rajasthan", title: "Jaipur Hawa Mahal", look: "3D",
    summary: "The couple walk past the pink Hawa Mahal at golden hour, then a haldi in a haveli courtyard.",
    card: { paper: "#fdeee6", line: "#c0714f", ink: "#7a1740" }, petals: ["#e0457b", "#f5a623", "#f9c9b6"], scenes: JAIPUR,
    sample: samples(JAIPUR, { date: "2027-11-21", time: "19:00", functions: { "jaipur-2": ["2027-11-20", "10:30"] } }, {
      en: { first: "Ananya", second: "Vikram", city: "Jaipur", venue: "Gulab Haveli, Amer Road, Jaipur", families: "With love, the Shekhawat and Jain families", functions: { "jaipur-2": { title: "Haldi", venue: "Gulab Haveli Courtyard", note: "Wear yellow" } } },
      hi: { first: "अनन्या", second: "विक्रम", city: "जयपुर", venue: "गुलाब हवेली, आमेर रोड, जयपुर", families: "सप्रेम, शेखावत एवं जैन परिवार", functions: { "jaipur-2": { title: "हल्दी", venue: "गुलाब हवेली आँगन", note: "पहनावा: पीला" } } },
    }),
  },
  {
    slug: "kerala-backwaters", place: "Alappuzha, Kerala", title: "Kerala Backwaters", look: "3D",
    summary: "A houseboat at sunrise among palms and lotus flowers, then garlands by the light of brass lamps.",
    card: { paper: "#fbf5e4", line: "#b8912f", ink: "#274a2e" }, petals: ["#ffffff", "#f6c445", "#f08a3c"], scenes: KERALA,
    sample: samples(KERALA, { date: "2027-12-12", time: "10:15", functions: { "kerala-2": ["2027-12-12", "10:15"] } }, {
      en: { first: "Devika", second: "Nikhil", city: "Alappuzha", venue: "Thamara Tharavadu, Alappuzha", families: "With love, the Menon and Nair families", functions: { "kerala-2": { title: "Wedding", venue: "Thamara Tharavadu", note: "Sadya after the ceremony" } } },
      hi: { first: "देविका", second: "निखिल", city: "आलप्पुझा", venue: "तामरा तरवाड़, आलप्पुझा", families: "सप्रेम, मेनन एवं नायर परिवार", functions: { "kerala-2": { title: "शुभ विवाह", venue: "तामरा तरवाड़", note: "विवाह के बाद साद्या भोज" } } },
    }),
  },
  {
    slug: "goa-beach-sunset", place: "Goa", title: "Goa Beach Sunset", look: "3D",
    summary: "A barefoot walk along the beach at sunset, then dancing by a bonfire under string lights.",
    card: { paper: "#fff3ea", line: "#dd8a5e", ink: "#3b3268" }, petals: ["#ffffff", "#ffd1b8", "#f7a6b5"], scenes: GOA,
    sample: samples(GOA, { date: "2027-12-04", time: "16:30", functions: { "goa-2": ["2027-12-04", "19:30"] } }, {
      en: { first: "Tara", second: "Neil", city: "Goa", venue: "Casa Frangipani, South Goa", families: "With love, the Kapoor and D'Souza families", functions: { "goa-2": { title: "Beach Party", venue: "By the bonfire", note: "Flat shoes, happy feet" } } },
      hi: { first: "तारा", second: "नील", city: "गोवा", venue: "कासा फ्रांजीपानी, दक्षिण गोवा", families: "सप्रेम, कपूर एवं डिसूज़ा परिवार", functions: { "goa-2": { title: "बीच पार्टी", venue: "समुद्र किनारे", note: "संगीत, नृत्य और सितारे" } } },
    }),
  },
  {
    slug: "kashmir-dal-lake", place: "Srinagar, Kashmir", title: "Kashmir Dal Lake", look: "3D",
    summary: "A flower-filled shikara below snowy mountains, then a warm mehndi evening with a samovar.",
    card: { paper: "#f7efe6", line: "#a9793f", ink: "#6b1531" }, petals: ["#c8432b", "#e39a2d", "#8f1d2c"], scenes: KASHMIR,
    sample: samples(KASHMIR, { date: "2027-10-17", time: "13:00", functions: { "kashmir-2": ["2027-10-16", "18:00"] } }, {
      en: { first: "Zoya", second: "Armaan", city: "Srinagar", venue: "Chinar Bagh, Boulevard Road, Srinagar", families: "With love, the Wani and Bhat families", functions: { "kashmir-2": { title: "Mehndi Raat", venue: "Walnut House", note: "Songs, kahwa and henna" } } },
      hi: { first: "ज़ोया", second: "अरमान", city: "श्रीनगर", venue: "चिनार बाग़, बुलेवार्ड रोड, श्रीनगर", families: "सप्रेम, वानी एवं भट परिवार", functions: { "kashmir-2": { title: "मेहंदी की रात", venue: "वॉलनट हाउस", note: "गीत, कहवा और मेहंदी" } } },
    }),
  },
  {
    slug: "punjab-mustard-fields", place: "Amritsar, Punjab", title: "Punjab Mustard Fields", look: "3D",
    summary: "Mustard flowers and a decorated tractor, then a bhangra night with the dhol.",
    card: { paper: "#fff6dc", line: "#d28a1c", ink: "#8a1746" }, petals: ["#f6c21c", "#ee7a1b", "#e0457b"], scenes: PUNJAB,
    sample: samples(PUNJAB, { date: "2027-11-28", time: "11:00", functions: { "punjab-2": ["2027-11-27", "20:00"] } }, {
      en: { first: "Simran", second: "Harjit", city: "Amritsar", venue: "Phulkari Farms, GT Road, Amritsar", families: "With love, the Gill and Sandhu families", functions: { "punjab-2": { title: "Sangeet Night", venue: "Phulkari Farms", note: "Dhol starts at eight" } } },
      hi: { first: "सिमरन", second: "हरजीत", city: "अमृतसर", venue: "फुलकारी फ़ार्म्स, जीटी रोड, अमृतसर", families: "सप्रेम, गिल एवं संधू परिवार", functions: { "punjab-2": { title: "संगीत की रात", venue: "फुलकारी फ़ार्म्स", note: "ढोल बजेगा, सब नाचेंगे" } } },
    }),
  },
  {
    slug: "kolkata-howrah", place: "Kolkata, West Bengal", title: "Kolkata by the Hooghly", look: "3D",
    summary: "A yellow taxi with Howrah Bridge behind, then the shubho drishti in an old mansion.",
    card: { paper: "#fdf3e7", line: "#c79a3c", ink: "#8f1420" }, petals: ["#ffffff", "#c4202f", "#f2d9a4"], scenes: KOLKATA,
    sample: samples(KOLKATA, { date: "2027-12-09", time: "19:30", functions: { "kolkata-2": ["2027-12-09", "19:30"] } }, {
      en: { first: "Ishani", second: "Anirban", city: "Kolkata", venue: "Shiuli Bari, Ballygunge, Kolkata", families: "With love, the Sen and Ghosh families", functions: { "kolkata-2": { title: "Shubho Bibaho", venue: "Shiuli Bari", note: "Dinner follows" } } },
      hi: { first: "ईशानी", second: "अनिर्बान", city: "कोलकाता", venue: "शिउली बाड़ी, बालीगंज, कोलकाता", families: "सप्रेम, सेन एवं घोष परिवार", functions: { "kolkata-2": { title: "शुभ विवाह", venue: "शिउली बाड़ी", note: "तत्पश्चात् रात्रि भोज" } } },
    }),
  },
  {
    slug: "tamil-temple-town", place: "Kumbakonam, Tamil Nadu", title: "Tamil Temple Town", look: "3D",
    summary: "A morning walk below the gopuram, then the couple on the oonjal swing.",
    card: { paper: "#fff5e0", line: "#c08a25", ink: "#8b1a1a" }, petals: ["#ffffff", "#f5b125", "#ee7a1b"], scenes: TAMIL,
    sample: samples(TAMIL, { date: "2027-11-14", time: "07:30", functions: { "tamil-2": ["2027-11-14", "07:30"] } }, {
      en: { first: "Janani", second: "Karthik", city: "Kumbakonam", venue: "Malligai Mahal, Kumbakonam", families: "With love, the Iyer and Raman families", functions: { "tamil-2": { title: "Oonjal & Muhurtham", venue: "Malligai Mahal", note: "Breakfast from 6:30 AM" } } },
      hi: { first: "जननी", second: "कार्तिक", city: "कुंभकोणम", venue: "मल्लिगै महल, कुंभकोणम", families: "सप्रेम, अय्यर एवं रमन परिवार", functions: { "tamil-2": { title: "ऊंजल एवं मुहूर्त", venue: "मल्लिगै महल", note: "जलपान सुबह 6:30 बजे से" } } },
    }),
  },
  {
    slug: "pune-sahyadri", place: "Pune, Maharashtra", title: "Pune and the Sahyadri", look: "3D",
    summary: "A hill fort after the rain, then garlands between the carved pillars of an old wada.",
    card: { paper: "#fff4e0", line: "#c5832a", ink: "#7c1f2b" }, petals: ["#f39a1f", "#c4202f", "#ffe3a3"], scenes: PUNE,
    sample: samples(PUNE, { date: "2027-12-19", time: "12:10", functions: { "pune-2": ["2027-12-19", "12:10"] } }, {
      en: { first: "Mrunal", second: "Tejas", city: "Pune", venue: "Chandan Wada, Sadashiv Peth, Pune", families: "With love, the Deshpande and Joshi families", functions: { "pune-2": { title: "Wedding", venue: "Chandan Wada", note: "Lunch follows" } } },
      hi: { first: "मृणाल", second: "तेजस", city: "पुणे", venue: "चंदन वाडा, सदाशिव पेठ, पुणे", families: "सप्रेम, देशपांडे एवं जोशी परिवार", functions: { "pune-2": { title: "शुभ विवाह", venue: "चंदन वाडा", note: "तत्पश्चात् भोजन" } } },
    }),
  },
  {
    slug: "kutch-white-rann", place: "Kutch, Gujarat", title: "White Rann of Kutch", look: "3D",
    summary: "The white desert at pink sunset, then garba among mirror-work village huts.",
    card: { paper: "#fff1ef", line: "#c26a4e", ink: "#8c1c2f" }, petals: ["#d8324a", "#f2b233", "#3f8f86"], scenes: KUTCH,
    sample: samples(KUTCH, { date: "2027-12-26", time: "17:30", functions: { "kutch-2": ["2027-12-25", "20:30"] } }, {
      en: { first: "Hetvi", second: "Parth", city: "Kutch", venue: "Chandni Camp, Dhordo, Kutch", families: "With love, the Patel and Shah families", functions: { "kutch-2": { title: "Garba Night", venue: "Village Courtyard", note: "Bring your dandiya" } } },
      hi: { first: "हेतवी", second: "पार्थ", city: "कच्छ", venue: "चाँदनी कैंप, धोरडो, कच्छ", families: "सप्रेम, पटेल एवं शाह परिवार", functions: { "kutch-2": { title: "गरबा की रात", venue: "गाँव का आँगन", note: "अपनी डांडिया साथ लाएँ" } } },
    }),
  },
  {
    slug: "hyderabad-charminar", place: "Hyderabad, Telangana", title: "Hyderabad Charminar", look: "3D",
    summary: "Lanterns on a terrace with Charminar behind, then the nikah through a curtain of flowers.",
    card: { paper: "#f6f1e2", line: "#b0903f", ink: "#1f4a3d" }, petals: ["#ffffff", "#c4324a", "#f3dca0"], scenes: HYDERABAD,
    sample: samples(HYDERABAD, { date: "2027-11-06", time: "19:45", functions: { "hyderabad-2": ["2027-11-06", "19:45"] } }, {
      en: { first: "Sana", second: "Faizan", city: "Hyderabad", venue: "Moti Mahal Gardens, Hyderabad", families: "With love, the Siddiqui and Khan families", functions: { "hyderabad-2": { title: "Nikah", venue: "Moti Mahal Gardens", note: "Dinner follows" } } },
      hi: { first: "सना", second: "फ़ैज़ान", city: "हैदराबाद", venue: "मोती महल गार्डन्स, हैदराबाद", families: "सप्रेम, सिद्दीक़ी एवं ख़ान परिवार", functions: { "hyderabad-2": { title: "निकाह", venue: "मोती महल गार्डन्स", note: "तत्पश्चात् रात्रि भोज" } } },
    }),
  },
];

export const getReel = (slug: string): Reel | null => REELS.find((r) => r.slug === slug) ?? null;

// --- timing -----------------------------------------------------------------

export const REEL_FPS = 24;
/** A new scene starts every 8 seconds and stays for 9, so each pair overlaps for one. */
export const SCENE_STEP = 8;
export const SCENE_LENGTH = 9;
const CARD_LENGTH = 5;

export function activeScenes(reel: Reel, details: ReelDetails): ReelScene[] {
  return reel.scenes.filter((s) => !s.optional || details.scenes[s.id]?.on !== false);
}
export const reelSeconds = (sceneCount: number) => sceneCount * SCENE_STEP + CARD_LENGTH;
export const reelMusic = (sceneCount: number) => `/ai-wedding-reels/music-${reelSeconds(sceneCount)}.m4a`;

// --- words ------------------------------------------------------------------

const LOCALE: Record<ReelLang, string> = { en: "en-GB", hi: "hi-IN" };

/** "2027-02-14" as "Sunday, 14 February 2027". These are plain days, so no timezone may move them. */
export function reelDate(date: string, lang: ReelLang, weekday = true): string {
  const day = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(day.getTime())) return "";
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE[lang], { ...o, timeZone: "UTC", numberingSystem: "latn" }).format(day);
  const full = part({ day: "numeric", month: "long", year: "numeric" });
  return weekday ? `${part({ weekday: "long" })}, ${full}` : full;
}

export function reelTime(time: string, lang: ReelLang): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return "";
  const hour = Number(match[1]);
  const clock = `${hour % 12 || 12}${match[2] === "00" ? "" : `:${match[2]}`}`;
  if (lang === "en") return `${clock} ${hour < 12 ? "AM" : "PM"}`;
  const part = hour < 4 ? "रात" : hour < 12 ? "सुबह" : hour < 16 ? "दोपहर" : hour < 20 ? "शाम" : "रात";
  return `${part} ${clock} बजे`;
}

/** Changes the language of everything the couple hasn't written themselves. */
export function switchReelLang(reel: Reel, details: ReelDetails, lang: ReelLang): ReelDetails {
  const from = reel.sample[details.lang];
  const to = reel.sample[lang];
  const keys = ["first", "second", "joiner", "intro", "families", "city", "venue", "closing"] as const;
  const next: ReelDetails = { ...details, lang, scenes: { ...details.scenes } };
  for (const key of keys) if (details[key] === from[key]) next[key] = to[key];
  for (const [id, scene] of Object.entries(details.scenes)) {
    const a = from.scenes[id];
    const b = to.scenes[id];
    if (!a || !b) continue;
    next.scenes[id] = { ...scene, title: scene.title === a.title ? b.title : scene.title, venue: scene.venue === a.venue ? b.venue : scene.venue, note: scene.note === a.note ? b.note : scene.note };
  }
  return next;
}

// --- checking ---------------------------------------------------------------

/** Longest text for each field; the inputs use the same numbers. */
export const REEL_LIMITS = { name: 40, joiner: 20, line: 90, venue: 120, title: 40 } as const;

const line = (max: number) => z.string().max(max, `Please keep each line under ${max} characters.`).transform((v) => v.replace(/\s+/g, " ").trim());
const day = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Please check the dates.").refine((v) => !v || !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Please check the dates.");
const clock = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "Please check the times.");

const sceneSchema = z.object({ on: z.boolean(), title: line(REEL_LIMITS.title), date: day, time: clock, venue: line(REEL_LIMITS.venue), note: line(REEL_LIMITS.line) });
const detailsSchema = z.object({
  lang: z.enum(["en", "hi"]),
  music: z.boolean(),
  first: line(REEL_LIMITS.name).pipe(z.string().min(1, "Please add both names.")),
  second: line(REEL_LIMITS.name).pipe(z.string().min(1, "Please add both names.")),
  joiner: line(REEL_LIMITS.joiner),
  intro: line(REEL_LIMITS.line),
  families: line(REEL_LIMITS.line),
  date: day,
  time: clock,
  city: line(REEL_LIMITS.name),
  venue: line(REEL_LIMITS.venue),
  closing: line(REEL_LIMITS.line),
  contact: line(REEL_LIMITS.line),
  scenes: z.record(z.string(), sceneSchema),
});

/** Checks details from a browser, keeping only the scenes this reel really has. */
export function parseReelDetails(reel: Reel, input: unknown): { success: true; data: ReelDetails } | { success: false; error: string } {
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Please check your details." };
  const scenes: ReelDetails["scenes"] = {};
  for (const scene of reel.scenes) {
    if (scene.kind !== "function") continue;
    const given = parsed.data.scenes[scene.id] ?? reel.sample[parsed.data.lang].scenes[scene.id];
    if (given) scenes[scene.id] = { ...given, on: scene.optional ? given.on : true };
  }
  return { success: true, data: { ...parsed.data, scenes } };
}

/** True while a name still belongs to the sample couple, so nobody pays for someone else's reel by accident. */
export function hasSampleNames(reel: Reel, details: ReelDetails): boolean {
  return (["en", "hi"] as const).some((lang) => details.first.trim() === reel.sample[lang].first && details.second.trim() === reel.sample[lang].second);
}
