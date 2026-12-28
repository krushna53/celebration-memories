import type { PageSection, ReelCamera, ReelLanguage, ReelScene, ReelStyle, Storyboard } from "../../types/template-reels";

/** Shared by the admin page and scripts/template-reels (Node, no build step: keep imports relative). */

/** Our own green-screen photos (AI-made people, not real ones). Files: scripts/template-reels/plates/<key>.jpg. */
export const REEL_PLATES: Record<string, { style: ReelStyle; label: string; person: string }> = {
  desk: { style: "laptop", label: "Study desk, warm lamp", person: "No person" },
  hands: { style: "phone", label: "Curtains at sunset", person: "Woman's hands, cream knit" },
  friends: { style: "phone", label: "Sofa, Mumbai evening", person: "Two friends sharing a phone" },
};

export const REEL_CAMERAS: Record<ReelCamera, string> = { push: "Slow push in", drift: "Gentle drift", close: "Close on the screen" };

/** The cover holds the first moment, so WhatsApp and Instagram get a proper thumbnail. */
export const COVER_SECONDS = 0.6;
/** Shortest time each part needs on screen, however short its line. */
const LEAST = { hook: 2, reveal: 4.2, beat: 2.2, end: 3 };
const BREATH = 0.3;
/** Speech may be quickened this much before it sounds rushed. */
const MAX_TEMPO = 1.18;

export const HOOKS: Record<ReelLanguage, string[]> = {
  English: [
    "What if your wedding invitation looked this beautiful?",
    "Your wedding deserves more than a PDF.",
    "Imagine opening your wedding invitation like this.",
    "One link. Your entire wedding story.",
    "Would you choose this wedding website?",
  ],
  Hinglish: [
    "Socho, aapka wedding invite aisa khule!",
    "Shaadi ka card, sirf PDF kyun?",
    "Ek link. Poori shaadi ki kahani.",
    "Kya aap ye wedding website choose karoge?",
  ],
};

export const CTAS: Record<ReelLanguage, string[]> = {
  English: [
    "Which design would you choose? Comment below.",
    "Tag someone planning their wedding.",
    "Follow EveryMoment for more wedding inspiration.",
    "Visit everymoment.in to explore your wedding website.",
  ],
  Hinglish: [
    "Aap kaunsa design choose karoge? Comment karo.",
    "Usse tag karo jiski shaadi aa rahi hai.",
    "Apna design dekho, everymoment.in par.",
  ],
};

/** Most useful first. A line may only promise what that section really shows. */
const SECTION_LINES: Record<string, Record<ReelLanguage, string>> = {
  ceremonies: { English: "Every ceremony, with its time and venue.", Hinglish: "Har function ka time aur venue." },
  rsvp: { English: "Guests can RSVP right here.", Hinglish: "Guests yahin RSVP kar sakte hain." },
  countdown: { English: "A live countdown to the big day.", Hinglish: "Shaadi ka live countdown." },
  date: { English: "The date, waiting to be revealed.", Hinglish: "Date, ek pyaare reveal ke saath." },
  gallery: { English: "Your photos, beautifully framed.", Hinglish: "Aapki photos, khoobsurat frame mein." },
  story: { English: "Your story, told your way.", Hinglish: "Aapki kahani, aapke andaaz mein." },
  directions: { English: "Directions for every guest.", Hinglish: "Har guest ke liye directions." },
  details: { English: "Every detail your guests need.", Hinglish: "Guests ke liye saari details." },
  welcome: { English: "A warm welcome from both families.", Hinglish: "Dono families ka pyaara welcome." },
};

const KINDS: [RegExp, string][] = [
  [/ceremon|\bfest|festivit|functions|schedule|\bevents\b/, "ceremonies"],
  [/rsvp/, "rsvp"],
  [/count(ing )?down/, "countdown"],
  [/\bdate\b/, "date"],
  [/gallery|photos/, "gallery"],
  [/story/, "story"],
  [/reach|direction|\bmap\b|venue/, "directions"],
  [/guest-details|for our guests|dress code/, "details"],
  [/welcome/, "welcome"],
];

/** What a page section is, from its id and heading. Undefined: not worth showing on its own. */
export function sectionKind(id: string, heading: string): string | undefined {
  // The id is the designers' own label, so it wins over the heading's wording.
  return [id, heading].map((words) => KINDS.find(([test]) => test.test(words.toLowerCase()))?.[1]).find(Boolean);
}

const pick = <T,>(list: readonly T[], turn: number): T => list[((turn % list.length) + list.length) % list.length]!;
/** The first scenes sell the setting; the showcase must stay sharp and steady, so it always uses the photo. */
const AI_SCENES = new Set(["hook", "reveal"]);

export function buildStoryboard(input: { style: ReelStyle; sections: PageSection[]; seconds: number; language: ReelLanguage; turn: number; ai: boolean }): Storyboard {
  const { style, sections, language, turn } = input;
  const showcase = input.seconds - COVER_SECONDS - 11;
  const wanted = Object.keys(SECTION_LINES);
  const best = sections
    .filter((section, index) => wanted.includes(section.kind) && sections.findIndex((other) => other.kind === section.kind) === index)
    .sort((a, b) => wanted.indexOf(a.kind) - wanted.indexOf(b.kind))
    .slice(0, Math.max(1, Math.min(4, Math.round(showcase / 2.8))));
  if (!best.length) throw new Error("No showable section was found on this design's page.");
  // Shown in the page's own order, so the scroll only ever goes down.
  const beats = sections.filter((section) => best.includes(section)).map((section) => ({ section: section.id, line: SECTION_LINES[section.kind]![language] }));
  // Laptop and phone reels of one design are made together: start them on different hooks and endings.
  const offset = turn + (style === "phone" ? 2 : 0);
  const hook = pick(HOOKS[language], offset);
  const cta = pick(CTAS[language], offset + 1);
  const plates = Object.keys(REEL_PLATES).filter((key) => REEL_PLATES[key]!.style === style);
  const scene = (id: ReelScene["id"], line: string): ReelScene => ({ id, line, source: input.ai && AI_SCENES.has(id) ? "ai" : "photo", take: 1 });
  return {
    style, language, hook, cta,
    plate: pick(plates, turn),
    camera: pick(Object.keys(REEL_CAMERAS) as ReelCamera[], turn),
    seconds: input.seconds,
    music: turn % 3 === 2 ? "celebration" : "cinematic",
    scenes: [
      scene("hook", hook),
      scene("reveal", language === "Hinglish" ? "Ek tap, aur invitation khul jaata hai." : "One tap, and the invitation opens."),
      { ...scene("showcase", ""), beats },
      scene("end", cta),
    ],
  };
}

export interface TimelinePart {
  scene: ReelScene["id"];
  section?: string;
  line: string;
  from: number;
  to: number;
}

/** What a line roughly takes to say, for a reel without a voice and for checking edits before one is made. */
export const readingSeconds = (line: string) => 0.5 + line.trim().split(/\s+/).length * 0.31;

/**
 * Who is on screen when, in seconds from the end of the cover. `spoken` is each line's real length, in order.
 * Lines too long for the reel are spoken faster (tempo), up to a limit.
 */
export function reelTimeline(board: Storyboard, spoken?: number[]): { parts: TimelinePart[]; tempo: number } {
  const lines = board.scenes.flatMap((scene): { scene: ReelScene["id"]; section?: string; line: string; least: number }[] => (scene.beats
    ? scene.beats.map((beat) => ({ scene: scene.id, section: beat.section, line: beat.line, least: LEAST.beat }))
    : [{ scene: scene.id, line: scene.line, least: LEAST[scene.id as "hook" | "reveal" | "end"] }]));
  const room = board.seconds - COVER_SECONDS;
  const needs = (tempo: number) => lines.map((part, index) => Math.max(part.least, (spoken?.[index] ?? readingSeconds(part.line)) / tempo + BREATH));
  const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
  let tempo = 1;
  while (sum(needs(tempo)) > room && tempo < MAX_TEMPO) tempo = Math.min(MAX_TEMPO, tempo + 0.01);
  const lengths = needs(tempo);
  const spare = room - sum(lengths);
  if (spare < -0.001) throw new Error(`The lines take about ${Math.ceil(sum(lengths) + COVER_SECONDS)} seconds to say. Shorten them, or make the reel longer.`);
  // Time left over goes to the website itself, not to the hook or the ending.
  const shown = lines.filter((part) => part.scene === "reveal" || part.scene === "showcase").length;
  let at = 0;
  const parts = lines.map((part, index) => {
    const from = at;
    at += lengths[index]! + (part.scene === "reveal" || part.scene === "showcase" ? spare / shown : 0);
    return { scene: part.scene, ...(part.section ? { section: part.section } : {}), line: part.line, from, to: at };
  });
  return { parts, tempo };
}

export function reelCaption(name: string, storyboard: Pick<Storyboard, "hook" | "cta" | "language" | "style">): string {
  const body = storyboard.language === "Hinglish"
    ? `Ye hai ${name}, EveryMoment ka wedding website design. Ek link mein saare functions, venue aur details.`
    : `This is ${name}, a wedding website design from EveryMoment. Your functions, venue and guest details in one link.`;
  const where = storyboard.style === "laptop"
    ? (storyboard.language === "Hinglish" ? "Laptop par bhi utna hi sundar." : "Shown here on a laptop, with a sample couple.")
    : (storyboard.language === "Hinglish" ? "Phone par bilkul aisa dikhta hai." : "Shown here on a phone, with a sample couple.");
  return `${storyboard.hook}\n\n${body} ${where}\n\n${storyboard.cta}`;
}

export function reelHashtags(name: string): string[] {
  const own = `#${name.replace(/[^\p{L}\p{N}]/gu, "")}`;
  return [...new Set([own, "#WeddingInvitation", "#WeddingWebsite", "#IndianWedding", "#DigitalInvitation", "#ShaadiInvite", "#EveryMoment"])];
}

const LINE_LIMIT = 90;
/** Checks a storyboard the owner edited. Returns the problem, or null. */
export function storyboardProblem(board: Storyboard): string | null {
  if (REEL_PLATES[board.plate]?.style !== board.style) return "Choose a background made for this style.";
  if (!(board.camera in REEL_CAMERAS)) return "Choose a camera move.";
  if (board.scenes.map((scene) => scene.id).join() !== "hook,reveal,showcase,end") return "The reel needs its four scenes.";
  if (!(board.seconds >= 15 && board.seconds <= 25)) return "The reel must be 15 to 25 seconds long.";
  if (!board.scenes[2]!.beats?.length) return "Show at least one section of the website.";
  const lines = board.scenes.flatMap((scene) => (scene.beats ? scene.beats.map((beat) => beat.line) : [scene.line]));
  if (lines.some((line) => !line.trim())) return "Every scene needs a line.";
  if (lines.some((line) => line.length > LINE_LIMIT)) return `Keep each line under ${LINE_LIMIT} characters.`;
  if (board.scenes.some((scene) => !Number.isInteger(scene.take) || scene.take < 1 || scene.take > 50)) return "That scene can't be redone again.";
  if (board.scenes.some((scene) => scene.source === "ai" && !AI_SCENES.has(scene.id))) return "Only the first two scenes can use an AI clip.";
  if (board.scenes[0]!.line !== board.hook || board.scenes[3]!.line !== board.cta) return "The hook and call to action must match their scenes.";
  try { reelTimeline(board); } catch (error) { return error instanceof Error ? error.message : "The lines don't fit."; }
  return null;
}
