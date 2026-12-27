import { z } from "zod";

export const ceremonies = [
  ["mehendi", "Mehendi"],
  ["sagan", "Sagan"],
  ["haldi", "Haldi"],
  ["sangeet", "Sangeet Night"],
  ["baraat", "Baraat"],
  ["anand", "Anand Karaj"],
  ["reception", "Reception"],
] as const;

export const scheduleFields = [
  ["name", "Ceremony name"], ["time", "Date and time"], ["venue", "Venue"], ["details", "Description"],
  ["dressCode", "Dress code"], ["imageUrl", "Image HTTPS URL"], ["mapsUrl", "Google Maps directions URL"],
] as const;
export function safeWeddingUrl(value: string | undefined, googleMaps = false): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    if (googleMaps && !["google.com", "www.google.com", "maps.google.com", "maps.app.goo.gl"].includes(url.hostname)) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}
const text = z.string().trim().max(2000);
const scheduleEntry = z.object({ key: z.string().max(64), name: text, time: text, venue: text, details: text,
  dressCode: text.optional(), imageUrl: text.optional(), mapsUrl: text.optional(),
  /** Which of the couple's own ceremony photos it shows (ceremonyPhotoSlots in wedding-parts.ts). */
  photo: z.string().regex(/^ceremonyPhoto\d{1,2}$/).optional(),
});
export const scheduleSchema = z.array(scheduleEntry).max(24).refine(
  (entries) => new Set(entries.map(({ key }) => key)).size === entries.length,
);
export type PreviewCeremony = z.infer<typeof scheduleEntry> & { /** That photo's address, while a page is drawn. */ photoUrl?: string };

export function parseSchedule(input: unknown) {
  if (typeof input !== "string" || input.length > 16000) return undefined;
  try {
    const result = scheduleSchema.safeParse(JSON.parse(input));
    return result.success ? result.data : undefined;
  } catch { return undefined; }
}

/** The regional designs show the reception once more, on a stage of its own (the same words as lib/regional-invite/build.ts). */
export const RECEPTION_WORDS = ["reception", "walima", "valima", "bou bhaat", "party"];
export const receptionIndex = (schedule: readonly { name: string }[]) => schedule.findIndex(({ name }) => RECEPTION_WORDS.some((word) => name.toLowerCase().includes(word)));

export function weddingSchedule(design: Record<string, string>): PreviewCeremony[] {
  return parseSchedule(design.ceremonySchedule) ?? ceremonies.flatMap(([key, label]) => {
    if (design[`${key}Visible`] === "false") return [];
    const [name, time, venue, details] = ["Title", "Time", "Venue", "Details"].map((part) => design[`${key}${part}`] ?? "");
    return name || time || venue || details ? [{ key, name: name || label, time: time ?? "", venue: venue ?? "", details: details ?? "" }] : [];
  });
}
