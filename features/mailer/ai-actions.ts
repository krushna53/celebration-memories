"use server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { CAMPAIGN_KINDS, type CampaignKind } from "@/types/mailer";
import { normalizeHex } from "@/lib/mailer/brand";
import { AiEmailError, generateEmailFromPrompt, type GeneratedEmail } from "@/lib/mailer/ai-email";
import { cleanPeople, type KnownPerson } from "@/lib/mailer/ai-names";
import {
  AiSocialError,
  COPY_TONES,
  generateCampaignSocialCopy,
  generateCelebrationCopy,
  type CelebrationCopy,
  type CopyPlatform,
  type CopyTone,
  type EmailAudience,
} from "@/lib/mailer/ai-social";

export type CelebrationCopyResult = { success: true; data: CelebrationCopy } | { success: false; error: string };

/**
 * "Write with AI" on the Publish page — one platform at a time, each in its
 * own style. Only fills the editor; nothing is posted or sent.
 */
export async function generateCelebrationCopyAction(input: {
  platform: CopyPlatform;
  kind: "birthday" | "anniversary";
  names: string[];
  /** Contact names, so they can be hidden from the AI. */
  people?: KnownPerson[];
  years: number[];
  companyName: string;
  tone: CopyTone;
  instruction?: string;
  current?: string;
  emailTo?: EmailAudience;
}): Promise<CelebrationCopyResult> {
  const admin = await getCurrentAdmin();
  if (!admin) return { success: false, error: "Please sign in again." };
  if (admin.role !== "client" && admin.role !== "owner") return { success: false, error: "Only the company's admin account can use the Mailer." };

  const platform: CopyPlatform = input?.platform === "instagram" || input?.platform === "email" ? input.platform : "linkedin";
  const tone: CopyTone = COPY_TONES.some((t) => t.tone === input?.tone) ? input.tone : "professional";
  const names = (Array.isArray(input?.names) ? input.names : []).map((n) => String(n).trim().slice(0, 80)).filter(Boolean).slice(0, 20);
  const years = (Array.isArray(input?.years) ? input.years : []).map((y) => Math.max(0, Math.min(80, Math.round(Number(y) || 0)))).slice(0, 20);

  try {
    const data = await generateCelebrationCopy({
      platform,
      kind: input?.kind === "birthday" ? "birthday" : "anniversary",
      names,
      people: cleanPeople(input?.people),
      years,
      companyName: String(input?.companyName ?? "").slice(0, 120),
      tone,
      instruction: typeof input?.instruction === "string" ? input.instruction : "",
      current: typeof input?.current === "string" ? input.current : "",
      emailTo: input?.emailTo === "celebrants" || input?.emailTo === "everyone" ? input.emailTo : "team",
    });
    return { success: true, data };
  } catch (err) {
    if (err instanceof AiSocialError) return { success: false, error: err.message };
    console.error("[mailer] AI celebration copy failed", err);
    return { success: false, error: "Couldn't write it. Please try again." };
  }
}

export type CampaignCopyResult = { success: true; data: { platform: "linkedin" | "instagram"; text: string } } | { success: false; error: string };

/**
 * Campaign editor → "Also share on" → Write with AI: a public LinkedIn post /
 * Instagram caption made from the campaign's email. Only fills the editor.
 */
export async function generateCampaignSocialCopyAction(input: {
  platform: "linkedin" | "instagram";
  kind: string;
  subject: string;
  message: string;
  headline: string;
  subline: string;
  companyName: string;
  tone: CopyTone;
  instruction?: string;
  current?: string;
  people?: KnownPerson[];
}): Promise<CampaignCopyResult> {
  const admin = await getCurrentAdmin();
  if (!admin) return { success: false, error: "Please sign in again." };
  if (admin.role !== "client" && admin.role !== "owner") return { success: false, error: "Only the company's admin account can use the Mailer." };
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  try {
    const data = await generateCampaignSocialCopy({
      platform: input?.platform === "instagram" ? "instagram" : "linkedin",
      kind: s(input?.kind, 40),
      subject: s(input?.subject, 300),
      message: s(input?.message, 6000),
      headline: s(input?.headline, 120),
      subline: s(input?.subline, 200),
      companyName: s(input?.companyName, 120),
      tone: COPY_TONES.some((t) => t.tone === input?.tone) ? input.tone : "professional",
      instruction: s(input?.instruction, 500),
      current: s(input?.current, 4000),
      people: cleanPeople(input?.people),
    });
    return { success: true, data };
  } catch (err) {
    if (err instanceof AiSocialError) return { success: false, error: err.message };
    console.error("[mailer] AI campaign post failed", err);
    return { success: false, error: "Couldn't write it. Please try again." };
  }
}

export type GenerateEmailResult = { success: true; data: GeneratedEmail } | { success: false; error: string };

/**
 * "Generate with AI" in the Mailer's template and campaign editors (both
 * mock and live mode). Same access rule as the rest of the Mailer: the
 * signed-in owner/client admin. Brand colours come from the browser only as
 * styling hints and are re-validated; nothing here touches stored data.
 */
export async function generateEmailAction(input: {
  prompt: string;
  kind: CampaignKind;
  currentHtml?: string | null;
  brand?: { primaryColor: string; secondaryColor: string; hasLogo: boolean } | null;
  people?: KnownPerson[];
}): Promise<GenerateEmailResult> {
  const admin = await getCurrentAdmin();
  if (!admin) return { success: false, error: "Please sign in again." };
  if (admin.role !== "client" && admin.role !== "owner") return { success: false, error: "Only the company's admin account can use the Mailer." };

  const prompt = typeof input?.prompt === "string" ? input.prompt : "";
  const kind = CAMPAIGN_KINDS.some((k) => k.kind === input?.kind) ? input.kind : "announcement";
  const primary = input?.brand ? normalizeHex(String(input.brand.primaryColor)) : null;
  const secondary = input?.brand ? normalizeHex(String(input.brand.secondaryColor)) : null;
  const brand = primary && secondary ? { primaryColor: primary, secondaryColor: secondary, hasLogo: Boolean(input.brand?.hasLogo) } : null;

  try {
    const data = await generateEmailFromPrompt({
      prompt,
      kind,
      currentHtml: typeof input?.currentHtml === "string" ? input.currentHtml : null,
      brand,
      people: cleanPeople(input?.people),
    });
    return { success: true, data };
  } catch (err) {
    if (err instanceof AiEmailError) return { success: false, error: err.message };
    console.error("[mailer] AI email generation failed", err);
    return { success: false, error: "Couldn't generate the email. Please try again." };
  }
}
