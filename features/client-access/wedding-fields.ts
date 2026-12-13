export const PUNJABI_TEMPLATE = "punjabi-wedding";
export const PUNJABI_DEMO_SLUG = "simran-arjun-punjabi-wedding";
export const PUNJABI_ART = "/punjabi-wedding/palace.webp";

export const ceremonies = [
  ["mehendi", "Mehendi"],
  ["sagan", "Sagan"],
  ["haldi", "Haldi"],
  ["sangeet", "Sangeet Night"],
  ["baraat", "Baraat"],
  ["anand", "Anand Karaj"],
  ["reception", "Reception"],
] as const;

export const weddingTextFields = [
  { key: "bride", label: "Bride’s name" },
  { key: "groom", label: "Groom’s name" },
  { key: "brideParents", label: "Bride’s parents" },
  { key: "groomParents", label: "Groom’s parents" },
  { key: "hashtag", label: "Wedding hashtag" },
  { key: "heroIntro", label: "Hero invitation line" },
  { key: "welcomeTitle", label: "Welcome heading" },
  { key: "countdownTitle", label: "Countdown heading" },
  { key: "scheduleTitle", label: "Ceremonies heading" },
  { key: "rsvpTitle", label: "RSVP heading" },
  { key: "memoriesTitle", label: "Guest sharing heading" },
  { key: "uploadLabel", label: "Photo and video sharing link" },
  { key: "galleryLabel", label: "Gallery link" },
  { key: "displayLabel", label: "Big-screen display link" },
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


export const weddingOpeningFields = ["openingStyle", "sealMonogram", "coupleCaricature"] as const;
export const sealMonogramLimit = 12;

export function isWeddingOpeningStyle(value: unknown, curtainAvailable: boolean): value is "none" | "envelope" | "ribbon" | "curtain" {
  return value === "none" || value === "envelope" || value === "ribbon" || (curtainAvailable && value === "curtain");
}

export function resolveWeddingOpeningStyle(value: unknown, curtainAvailable: boolean) {
  return isWeddingOpeningStyle(value, curtainAvailable) ? value : curtainAvailable ? "curtain" : "none";
}

export const weddingCaricatureOptions = [
  ["with-turban", "Caricature with turban"],
  ["without-turban", "Caricature without turban"],
  ["none", "No caricature"],
] as const;

export function isWeddingCaricature(value: unknown): value is (typeof weddingCaricatureOptions)[number][0] {
  return weddingCaricatureOptions.some(([option]) => value === option);
}
