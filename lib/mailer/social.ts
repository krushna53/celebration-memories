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
  /**
   * Per-network text from the Publish page (LinkedIn and Instagram each get
   * their own version). A network without one posts `caption`.
   */
  captions?: Partial<Record<SocialProvider, string>>;
  /** Set once an admin edits the caption — new names then don't overwrite it. */
  captionEdited: boolean;
  /** Public JPEG of the square card (the Social posts page; the fallback for both networks). */
  imageUrl: string | null;
  /**
   * Each network's own card: a wide 1200×627 one for LinkedIn and a tall
   * 1080×1350 (4:5) one for Instagram. A network without one posts `imageUrl`.
   */
  images?: Partial<Record<SocialProvider, string>>;
  /** Brand colours, logo and company name the cards were drawn with — a change redraws an unposted draft's cards. */
  cardKey?: string;
  status: "draft" | "posted" | "dismissed";
  targets: Partial<Record<SocialProvider, SocialTarget>>;
  createdAt: string;
  updatedAt: string;
}

/**
 * A campaign's own LinkedIn / Instagram post (Campaign editor → "Also share
 * on"): a public post that goes out together with the email — a card
 * (headline + line, brand colours) and a caption per network. Stored per
 * campaign, separately from the birthday / anniversary drafts.
 */
export interface CampaignSocialPost {
  /** The campaign's id. */
  id: string;
  /** Big text on the card, e.g. "Happy Diwali". */
  headline: string;
  /** Smaller line under it, e.g. "Wishing you light, joy and prosperity". */
  subline: string;
  captions: Partial<Record<SocialProvider, string>>;
  /**
   * "email" (default): the picture is the email itself, drawn in the admin's
   * browser; "card": a simple card from `headline` / `subline`.
   */
  imageSource?: "email" | "card";
  images: Partial<Record<SocialProvider, string>>;
  /** What the cards were drawn with (headline, line, brand, company) — a change draws them again. */
  cardKey: string;
  targets: Partial<Record<SocialProvider, SocialTarget>>;
  createdAt: string;
  updatedAt: string;
}

/** Campaign types that can also be shared publicly — not invitations, which are personal. */
export const SHAREABLE_CAMPAIGN_KINDS = ["diwali", "new_year", "announcement"] as const;

export function campaignCanBeShared(kind: string): boolean {
  return (SHAREABLE_CAMPAIGN_KINDS as readonly string[]).includes(kind);
}

export const CAMPAIGN_HEADLINE_MAX = 60;
export const CAMPAIGN_SUBLINE_MAX = 120;

/** Removes {{tokens}} — a public post has no recipient to fill them in for. */
export function withoutTokens(text: string): string {
  return text
    .replace(/\{\{\s*[\w.]+\s*\}\}/g, "")
    .replace(/[ \t]+([,.!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** The card's starting text for a campaign. */
export function defaultCampaignCard(kind: string, subject: string): { headline: string; subline: string } {
  if (kind === "diwali") return { headline: "Happy Diwali", subline: "Wishing you light, joy and prosperity" };
  if (kind === "new_year") return { headline: "Happy New Year", subline: "Thank you for being part of our journey" };
  const clean = withoutTokens(subject).replace(/[,\s]+$/, "");
  return { headline: (clean || "An update from our team").slice(0, CAMPAIGN_HEADLINE_MAX), subline: "" };
}

export function campaignHashtags(kind: string): string {
  return kind === "diwali" ? "#HappyDiwali #Diwali #FestivalOfLights" : kind === "new_year" ? "#HappyNewYear #NewYear" : "#Announcement";
}

/**
 * The email's own text for a public post: the message (tokens already filled
 * in for "friends") without the personal greeting line ("Dear friends,") or
 * leftover {{tokens}}, then the campaign's hashtags.
 */
export function captionFromEmail(message: string, kind: string, network: SocialProvider): string {
  const lines = withoutTokens(message.replace(/\r\n/g, "\n")).split("\n");
  let first = 0;
  while (first < lines.length && !lines[first]!.trim()) first += 1;
  const opener = lines[first]?.trim() ?? "";
  if (opener.length < 60 && /^(dear|hi|hello|hey|namaste|greetings)\b/i.test(opener)) lines.splice(first, 1);
  const text = lines
    .map((l) => l.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const tags = campaignHashtags(kind);
  const max = NETWORK_TEXT_MAX[network] - tags.length - 2;
  const fitted = text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
  return [fitted, tags].filter(Boolean).join("\n\n");
}

/** A simple starting caption (Write with AI does better): the card's text, a sign-off and hashtags. */
export function defaultCampaignCaption(kind: string, headline: string, subline: string, companyName: string, network: SocialProvider): string {
  const tags = campaignHashtags(kind);
  const sign = companyName.trim() ? `— Team ${companyName.trim()}` : "";
  const lead = `${headline.trim()}${/[!.?]$/.test(headline.trim()) ? "" : "!"}${network === "instagram" ? " ✨" : ""}`;
  return [lead, subline.trim(), sign, tags].filter(Boolean).join("\n\n");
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
export const NETWORK_TEXT_MAX: Record<SocialProvider, number> = { linkedin: 3000, instagram: CAPTION_MAX };

/** The text a network posts: its own version from the Publish page, else the shared caption. */
export function captionFor(post: Pick<SocialPost, "caption" | "captions">, network: SocialProvider): string {
  return post.captions?.[network]?.trim() || post.caption;
}

/** The card a network posts: its own design (wide for LinkedIn, tall for Instagram), else the square card. */
export function imageFor(post: Pick<SocialPost, "imageUrl" | "images">, network: SocialProvider): string | null {
  return post.images?.[network] || post.imageUrl;
}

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
