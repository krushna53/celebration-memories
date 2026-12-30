import type { PreviewCeremony } from "@/lib/wedding-content";
import { utcIsoToZonedInputValue } from "@/lib/timezone";
import { formatEventTime } from "@/lib/timezone";
import type { InviteConfig, InviteEvent } from "./build";
import themes from "./themes.json";

/** English for now, like the other wedding designs: the invocation and blessing in Roman letters. */
const ENGLISH_TEXT: Record<string, { invocation: string; blessing: string }> = {
  "gujarati-bandhani": { invocation: "|| Shri Ganeshaya Namah ||", blessing: "Shubh Lagna" },
  "bengali-topor": { invocation: "|| Shri Shri Prajapataye Namah ||", blessing: "Shubho Bibaho" },
  "telugu-pelli": { invocation: "|| Shri Ganeshaya Namah ||", blessing: "Shubha Vivaham" },
  "banarasi-ghat": { invocation: "|| Shri Ganeshaya Namah ||", blessing: "Shubh Vivah" },
  "vedic-minimal": { invocation: "|| Om ||", blessing: "Shubh Vivah" },
  "kerala-kasavu": { invocation: "|| Shri Ganeshaya Namah ||", blessing: "Mangala Ashamsakal" },
  "emerald-nikah": { invocation: "Bismillah ir-Rahman ir-Rahim", blessing: "Nikah Mubarak" },
  "kashmiri-chinar": { invocation: "|| Shri Ganeshaya Namah ||", blessing: "Shubh Vivah" },
  "odia-konark": { invocation: "|| Shri Jagannathaya Namah ||", blessing: "Shubha Bibaha" },
  "seaside-sunset": { invocation: "With love and blessings", blessing: "Happily Ever After" },
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "Friday, 12 February 2027 · 4:00 PM", "Feb 12, 2027 4pm", "2027-02-12 16:00" → { date: "2027-02-12", time: "4:00 PM" } */
export function parseCeremonyWhen(text: string): { date: string | null; time: string | null } {
  let date: string | null = null;
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const dmy = /(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/i.exec(text);
  const mdy = /([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i.exec(text);
  if (iso) date = `${iso[1]}-${iso[2]}-${iso[3]}`;
  else if (dmy && MONTHS.includes(dmy[2]!.toLowerCase())) date = `${dmy[3]}-${pad(MONTHS.indexOf(dmy[2]!.toLowerCase()) + 1)}-${pad(Number(dmy[1]))}`;
  else if (mdy && MONTHS.includes(mdy[1]!.toLowerCase())) date = `${mdy[3]}-${pad(MONTHS.indexOf(mdy[1]!.toLowerCase()) + 1)}-${pad(Number(mdy[2]))}`;
  const time = /\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?/i.exec(text)?.[0].trim() ?? null;
  return { date, time };
}

const firstName = (name: string | undefined) => name?.trim().split(/\s+/)[0] ?? "";

/** "+05:30" for a timezone at a moment. */
function utcOffset(iso: string, timezone: string): string {
  const local = utcIsoToZonedInputValue(iso, timezone);
  const [d, t] = local.split("T") as [string, string];
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  const [h, min] = t.split(":").map(Number) as [number, number];
  const minutes = Math.round((Date.UTC(y, m - 1, day, h, min) - Date.parse(iso)) / 60000);
  const abs = Math.abs(minutes);
  return `${minutes < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export interface RegionalWeddingData {
  /** themes.json id, e.g. "gujarati-bandhani" */
  theme: string;
  startAt: string;
  timezone: string;
  bride?: string;
  groom?: string;
  /** honoree name, used when bride/groom aren't filled in */
  honoreeName: string;
  brideParents?: string;
  groomParents?: string;
  /** "The Patel and Shah families" (event.hostedBy) */
  families?: string;
  venueName?: string | null;
  venueAddress?: string | null;
  mapsUrl?: string | null;
  schedule: PreviewCeremony[];
  /** RSVP replies go to this WhatsApp number */
  whatsapp?: string | null;
  couplePhoto?: string;
  venuePhoto?: string;
  /** Instead of the design's own invocation line. */
  blessing?: string;
  story?: { src: string; caption?: string }[];
  music?: boolean;
  /** The couple's own words; an empty one keeps the design's. */
  words?: { sonOf: string; daughterOf: string; muhurat: string; blessing: string; families: string; seal: string };
}

/** The project's wedding data in the shape of reference/configs/*.json, for build(). */
export function weddingToInviteConfig(data: RegionalWeddingData): InviteConfig {
  const theme = themes.find((t) => t.id === data.theme) ?? themes[themes.length - 1]!;
  const [honoreeA, honoreeB] = data.honoreeName.split(/\s*(?:&|\band\b)\s*/i);
  const bride = firstName(data.bride) || firstName(honoreeA) || "Bride";
  const groom = firstName(data.groom) || firstName(honoreeB) || "Groom";
  const local = utcIsoToZonedInputValue(data.startAt, data.timezone);
  const mainDate = local.slice(0, 10);
  const muhurat = formatEventTime(data.startAt, data.timezone);
  const venueName = data.venueName?.trim() || data.venueAddress?.trim() || "Venue to be announced";

  const events: InviteEvent[] = data.schedule.map((ceremony) => {
    const when = parseCeremonyWhen(ceremony.time);
    return {
      name: ceremony.name || "Celebration",
      date: when.date ?? mainDate,
      time: when.date ? when.time ?? "" : ceremony.time,
      ...(ceremony.venue ? { place: ceremony.venue } : {}),
      ...(ceremony.dressCode ? { dress: ceremony.dressCode } : {}),
    };
  });
  // The ceremony on the wedding day itself is the main one (the countdown and big date point at it)
  const mainWords = ["shaadi", "wedding", "vivah", "vivaah", "nikah", "biye", "anand karaj", "kalyanam", "pheras", "lagan", "lagna", "pelli", "bahaghara"];
  const main = events.find((e) => e.date === mainDate && mainWords.some((w) => e.name.toLowerCase().includes(w)))
    ?? events.find((e) => e.date === mainDate);
  if (main) main.main = true;
  else events.push({ name: "Wedding", date: mainDate, time: muhurat, main: true });

  const { words } = data, families = words?.families || data.families?.trim().replace(/^The /, "the ");
  const child = (of: string | undefined, fallback: string, names?: string) => names?.trim() ? `${of ?? fallback} ${names.trim()}`.trim() : "";
  return {
    groom, bride,
    groom_line: child(words?.sonOf, "son of", data.groomParents),
    bride_line: child(words?.daughterOf, "daughter of", data.brideParents),
    ...(families ? { families } : {}),
    // Only one step before the card opens: tap the seal, then the doors open by themselves.
    opening: "doors",
    muhurat,
    muhurat_label: words?.muhurat || theme.muhurat_label,
    ...ENGLISH_TEXT[theme.id],
    ...(words?.blessing ? { blessing: words.blessing } : {}),
    ...(words?.seal ? { initials: words.seal } : {}),
    ...(data.blessing ? { invocation: data.blessing } : {}),
    venue: { name: venueName, address: data.venueAddress?.trim() || "", ...(data.mapsUrl && /^https?:\/\//i.test(data.mapsUrl) ? { maps: data.mapsUrl } : {}) },
    events,
    theme: theme.id,
    music: data.music ?? true,
    rsvp: { whatsapp: data.whatsapp ?? "" },
    photos: { ...(data.couplePhoto ? { couple: data.couplePhoto } : {}), ...(data.venuePhoto ? { venue: data.venuePhoto } : {}), ...(data.story?.length ? { story: data.story } : {}) },
    utc_offset: utcOffset(data.startAt, data.timezone),
  };
}
