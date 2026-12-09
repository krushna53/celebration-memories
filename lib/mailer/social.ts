import type { MailerContact } from "@/types/mailer";
import { contactDisplayName } from "@/lib/mailer/email";
import { fillTemplateText, joinNames } from "@/lib/mailer/announcements";

/**
 * Social posts (Event Mailer → Social posts): on a colleague's birthday or
 * work anniversary the Mailer prepares a draft post — a card image plus a
 * caption — which an admin reviews and then posts to the connected LinkedIn
 * profile and/or Instagram business account. Nothing is posted on its own.
 * Pure parts shared by the page and the server (services/mailer/social-*.ts).
 */

export type SocialProvider = "linkedin" | "instagram";
export const SOCIAL_PROVIDERS: { provider: SocialProvider; label: string }[] = [
  { provider: "linkedin", label: "LinkedIn" },
  { provider: "instagram", label: "Instagram" },
];

export type SocialKind = "birthday" | "anniversary";

export interface SocialTarget {
  status: "posting" | "posted" | "failed";
  /** The post's id on the network, and a link to it when known. */
  postId: string | null;
  url: string | null;
  error: string | null;
  at: string;
}

export interface SocialPost {
  /** "<kind>_<YYYY-MM-DD>" — one post per type per day (several people share it). */
  id: string;
  kind: SocialKind;
  date: string;
  celebrantIds: string[];
  celebrantNames: string[];
  /** Work anniversaries: years per person (same order as the names). */
  years: number[];
  caption: string;
  /** Set once an admin edits the caption — new names then don't overwrite it. */
  captionEdited: boolean;
  /** Public JPEG of the card (Instagram fetches it from here). */
  imageUrl: string | null;
  status: "draft" | "posted" | "dismissed";
  targets: Partial<Record<SocialProvider, SocialTarget>>;
  createdAt: string;
  updatedAt: string;
}

export interface SocialAccountView {
  provider: SocialProvider;
  /** The app's LinkedIn/Instagram keys are set on the server. */
  configured: boolean;
  connected: boolean;
  /** Profile or account name shown on the page. */
  name: string | null;
  /** When the connection runs out and needs reconnecting. */
  expiresAt: string | null;
}

export interface SocialSettings {
  birthdayCaption: string;
  anniversaryCaption: string;
}

export const SOCIAL_TOKENS = [
  { token: "celebrant_names", label: "Everyone celebrated (\"Rahul Sharma & Priya Singh\")" },
  { token: "celebrant_first_name", label: "Their first names" },
  { token: "years", label: "Years with the company (anniversary)" },
  { token: "company_name", label: "Company name (Automations → Team announcements)" },
] as const;

/** Instagram allows 2,200 characters, LinkedIn 3,000. */
export const CAPTION_MAX = 2200;

export function defaultSocialSettings(): SocialSettings {
  return {
    birthdayCaption:
      "Happy Birthday, {{celebrant_names}}! 🎂\n\nWishing you a wonderful year ahead, full of joy and success. Thank you for everything you bring to the team.\n\nWith love, Team {{company_name}}\n\n#HappyBirthday #TeamCelebration",
    anniversaryCaption:
      "Congratulations, {{celebrant_names}}, on {{years}} years with {{company_name}}! 🎉\n\nThank you for your hard work and dedication. Here's to many more milestones together.\n\n#WorkAnniversary #TeamCelebration",
  };
}

export function cleanSocialSettings(input: unknown): SocialSettings {
  const s = (input ?? {}) as Partial<SocialSettings>;
  const d = defaultSocialSettings();
  const clean = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.replace(/\r\n/g, "\n").slice(0, CAPTION_MAX) : fallback);
  return { birthdayCaption: clean(s.birthdayCaption, d.birthdayCaption), anniversaryCaption: clean(s.anniversaryCaption, d.anniversaryCaption) };
}

export function socialPostId(kind: SocialKind, date: string): string {
  return `${kind}_${date}`;
}

/** The caption for the people celebrated, from the saved template. */
export function socialCaption(
  kind: SocialKind,
  people: readonly { contact: Pick<MailerContact, "firstName" | "lastName" | "email">; years: number }[],
  settings: SocialSettings,
  companyName: string,
): string {
  const years = [...new Set(people.map((p) => p.years).filter((y) => y > 0))];
  const tokens = {
    celebrant_names: joinNames(people.map((p) => contactDisplayName(p.contact as MailerContact))),
    celebrant_first_name: joinNames(people.map((p) => p.contact.firstName.trim() || contactDisplayName(p.contact as MailerContact))),
    years: kind === "anniversary" ? joinNames(years.map(String)) : "",
    company_name: companyName.trim(),
  };
  return fillTemplateText(kind === "birthday" ? settings.birthdayCaption : settings.anniversaryCaption, tokens).slice(0, CAPTION_MAX);
}

/**
 * LinkedIn's post text is "little text": these characters must be escaped or
 * the post is rejected/garbled. #hashtags become real LinkedIn hashtags.
 */
export function linkedinCommentary(caption: string): string {
  const escaped = caption.replace(/[\\|{}@[\]()<>#*_~]/g, (ch) => `\\${ch}`);
  return escaped.replace(/\\#([\p{L}\p{N}_]+)/gu, (_m, tag: string) => `{hashtag|\\#|${tag.replace(/\\_/g, "_")}}`);
}

/** A YYYY-MM LinkedIn API version two months back — LinkedIn keeps each version for about a year. */
export function linkedinApiVersion(nowMs: number, override?: string | null): string {
  if (override && /^\d{6}$/.test(override.trim())) return override.trim();
  const d = new Date(nowMs);
  const back = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 1));
  return `${back.getUTCFullYear()}${String(back.getUTCMonth() + 1).padStart(2, "0")}`;
}
