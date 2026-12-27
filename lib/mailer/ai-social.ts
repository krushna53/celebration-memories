import "server-only";
import OpenAI from "openai";

import { NETWORK_TEXT_MAX } from "@/lib/mailer/social";
import { createNameMask, PLACEHOLDER_RULES, type KnownPerson, type NameMask } from "@/lib/mailer/ai-names";
import { COPY_TONES, type CopyTone } from "@/lib/mailer/ai-social-tones";

export { COPY_TONES, type CopyTone };

/**
 * "Write with AI" on the Publish page: OpenAI (the same OPENAI_API_KEY as
 * the Mailer's other AI features) writes the celebration in the style each
 * platform needs — a professional LinkedIn post, a caption-first Instagram
 * post with hashtags, or a team email (subject, preview line, body, button).
 * Each platform has its own instructions and output shape; nothing is
 * shared between them. The result only fills the editor — nothing is
 * posted or sent from here. OpenAI gets placeholders instead of people's
 * names (lib/mailer/ai-names.ts).
 */

export class AiSocialError extends Error {}

export type CopyPlatform = "linkedin" | "instagram" | "email";

/**
 * Who the email goes to — it decides how the email is written:
 *   celebrants  the people being celebrated, wished directly ("Happy birthday, Alka!")
 *   team        colleagues, told about it and invited to wish them
 *   everyone    both at once: wishes them and invites everyone else to join in
 */
export type EmailAudience = "celebrants" | "team" | "everyone";

export interface CelebrationCopyParams {
  platform: CopyPlatform;
  kind: "birthday" | "anniversary";
  names: string[];
  /** The company's contacts, so their names are hidden from the AI too. */
  people?: readonly KnownPerson[];
  /** Work anniversaries: years per person (same order as names). */
  years: number[];
  companyName: string;
  tone: CopyTone;
  /** Optional extra wishes from the admin ("mention she leads the design team", "in Hinglish"). */
  instruction?: string;
  /** The text currently in the editor, to improve instead of starting over. */
  current?: string;
  /** Email only: who receives it (default "team"). */
  emailTo?: EmailAudience;
}

export type CelebrationCopy =
  | { platform: "linkedin" | "instagram"; text: string }
  | { platform: "email"; subject: string; preheader: string; body: string; ctaLabel: string };

/** One model call: instructions + input in, the raw JSON text out. Swappable in tests. */
export type CompleteFn = (args: { instructions: string; input: string; schema: Record<string, unknown>; name: string }) => Promise<string>;

const INSTRUCTION_MAX = 500;
const CURRENT_MAX = 4000;

const TONE_HINT: Record<CopyTone, string> = {
  professional: "professional and appreciative",
  warm: "warm, personal and heartfelt",
  fun: "light, playful and upbeat (still respectful)",
};

const RULES: Record<CopyPlatform, string> = {
  linkedin: `You write LinkedIn posts for a company page/profile celebrating a colleague.
- Professional, sincere, specific; 2–4 short paragraphs, 400–1,300 characters in total.
- Open with a strong first line (it shows before "see more").
- At most 2 emoji. No @mentions (you don't know their handles). No links.
- End with 3–5 relevant hashtags on their own line, e.g. #WorkAnniversary.
- Never invent achievements, roles or facts that weren't given — praise in general terms instead.
- Hard limit: ${NETWORK_TEXT_MAX.linkedin} characters.
Reply with JSON: {"text": string}.`,
  instagram: `You write Instagram captions for a company account celebrating a colleague.
- Caption-first and visual: a short punchy first line, then 1–3 short lines; emoji welcome (3–6).
- Keep the caption itself under 600 characters, then a blank line and 6–12 relevant hashtags.
- No @mentions (you don't know their handles), no links (they don't work in captions).
- Never invent achievements, roles or facts that weren't given.
- Hard limit: ${NETWORK_TEXT_MAX.instagram} characters including hashtags.
Reply with JSON: {"text": string}.`,
  email: `{{EMAIL_OPENING}}
- "subject": ≤ 70 characters, friendly, includes the name(s).
- "preheader": ≤ 110 characters — the inbox preview line, adds something the subject doesn't say.
- "body": plain text only (no HTML, no markdown), 2–4 short paragraphs separated by a blank line.
  Greet the reader with "Hi {{first_name}}," and sign off with "{{sender_name}}" on the last line.
  {{EMAIL_BODY}} Don't use other {{tokens}}.
- "ctaLabel": {{EMAIL_CTA}}
- No unsubscribe text or legal footer — the app adds its own.
- Never invent achievements, roles or facts that weren't given.
Reply with JSON: {"subject": string, "preheader": string, "body": string, "ctaLabel": string}.`,
};

const SCHEMAS: Record<CopyPlatform, Record<string, unknown>> = {
  linkedin: { type: "object", additionalProperties: false, required: ["text"], properties: { text: { type: "string" } } },
  instagram: { type: "object", additionalProperties: false, required: ["text"], properties: { text: { type: "string" } } },
  email: {
    type: "object",
    additionalProperties: false,
    required: ["subject", "preheader", "body", "ctaLabel"],
    properties: { subject: { type: "string" }, preheader: { type: "string" }, body: { type: "string" }, ctaLabel: { type: "string" } },
  },
};

const EMAIL_TO: Record<EmailAudience, { opening: string; body: string; cta: string }> = {
  celebrants: {
    opening: "You write a short, personal email from the company straight to the colleague being celebrated, wishing them.",
    body: 'The reader IS the person being celebrated: speak to them directly ("you"), wish them and thank them. Never describe them in the third person and never ask them to wish themselves.',
    cta: 'usually "" (no button); only a short label if a link really fits.',
  },
  team: {
    opening: "You write a short internal email to colleagues announcing and celebrating a team member.",
    body: "Invite colleagues to wish them.",
    cta: 'a short button label such as "Send your wishes", or "" when a button makes no sense.',
  },
  everyone: {
    opening: "You write a short email to the whole team (the colleague being celebrated receives it too) celebrating that colleague.",
    body: "Wish the colleague warmly by name and invite everyone to join in; it must read well both for them and for their colleagues.",
    cta: 'a short button label such as "Send your wishes", or "" when a button makes no sense.',
  },
};

export function copyInstructions(platform: CopyPlatform, emailTo: EmailAudience = "team"): string {
  const rules =
    platform === "email"
      ? RULES.email
          .replace("{{EMAIL_OPENING}}", EMAIL_TO[emailTo].opening)
          .replace("{{EMAIL_BODY}}", EMAIL_TO[emailTo].body)
          .replace("{{EMAIL_CTA}}", EMAIL_TO[emailTo].cta)
      : RULES[platform];
  return `${rules}
Write in the language the admin's extra wishes are written in (English, Hindi, Hinglish…); if there are none, write in English.
${PLACEHOLDER_RULES}`;
}

export function copyInput(p: CelebrationCopyParams, hide: NameMask): string {
  const people =
    p.kind === "anniversary"
      ? hide.celebrated.map((n, i) => `${n} (${p.years[i] ?? "?"} year${p.years[i] === 1 ? "" : "s"})`).join(", ")
      : hide.celebrated.join(", ");
  const parts = [
    `Occasion: ${p.kind === "birthday" ? "birthday" : "work anniversary"}.`,
    `Celebrating: ${people}.`,
    `Company: ${p.companyName.trim() || "(not given — don't name the company)"}.`,
    `Tone: ${TONE_HINT[p.tone]}.`,
  ];
  if (p.instruction?.trim()) parts.push(`Extra wishes from the admin: ${hide.mask(p.instruction.trim().slice(0, INSTRUCTION_MAX))}`);
  if (p.current?.trim()) parts.push(`Improve this current draft rather than starting over:\n${hide.mask(p.current.trim().slice(0, CURRENT_MAX))}`);
  return parts.join("\n");
}

function defaultComplete(apiKey: string): CompleteFn {
  const client = new OpenAI({ apiKey });
  const model = process.env.OPENAI_TEXT_MODEL || "gpt-5.6-luna";
  return async ({ instructions, input, schema, name }) => {
    const response = await client.responses.create({
      model,
      instructions,
      input,
      max_output_tokens: 4000,
      text: { format: { type: "json_schema", name, schema, strict: true } },
    });
    return response.output_text?.trim() ?? "";
  };
}

const str = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");

export async function generateCelebrationCopy(params: CelebrationCopyParams, complete?: CompleteFn): Promise<CelebrationCopy> {
  if (!params.names.length) throw new AiSocialError("There's no one to celebrate on this day.");
  let run = complete;
  if (!run) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new AiSocialError("Write with AI isn't configured — add OPENAI_API_KEY to enable it.");
    run = defaultComplete(apiKey);
  }

  const hide = createNameMask(params.names, params.people ?? []);
  let raw: string;
  try {
    raw = await run({ instructions: copyInstructions(params.platform, params.emailTo), input: copyInput(params, hide), schema: SCHEMAS[params.platform], name: `${params.platform}_copy` });
  } catch (err) {
    throw new AiSocialError(`Write with AI failed: ${err instanceof Error ? err.message : "unknown error"}`);
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new AiSocialError("The AI's answer was cut off. Please try again.");
  }

  if (params.platform === "email") {
    const body = hide.unmask(str(parsed.body));
    if (!body) throw new AiSocialError("The AI returned an empty email. Please try again.");
    return {
      platform: "email",
      subject: hide.unmask(str(parsed.subject)).slice(0, 200),
      preheader: hide.unmask(str(parsed.preheader)).slice(0, 200),
      body: body.slice(0, 10_000),
      ctaLabel: hide.unmask(str(parsed.ctaLabel)).slice(0, 60),
    };
  }
  const text = hide.unmask(str(parsed.text));
  if (!text) throw new AiSocialError("The AI returned an empty post. Please try again.");
  // Trim to the network's limit at a line break if possible, so hashtags aren't cut mid-word.
  const max = NETWORK_TEXT_MAX[params.platform];
  const fitted = text.length <= max ? text : text.slice(0, text.lastIndexOf("\n", max) > max * 0.6 ? text.lastIndexOf("\n", max) : max).trim();
  return { platform: params.platform, text: fitted };
}

// --- Campaign posts (Campaign editor → "Also share on") ----------------------------

export interface CampaignCopyParams {
  /** The company's contacts, so their names are hidden from the AI. */
  people?: readonly KnownPerson[];
  platform: "linkedin" | "instagram";
  /** The campaign type: "diwali", "new_year", "announcement". */
  kind: string;
  /** The email's subject and plain-text message — what the post is about. */
  subject: string;
  message: string;
  /** The card's headline and line, so the caption matches the image. */
  headline: string;
  subline: string;
  companyName: string;
  tone: CopyTone;
  instruction?: string;
  current?: string;
}

const CAMPAIGN_RULES: Record<"linkedin" | "instagram", string> = {
  linkedin: `You write a public LinkedIn post for a company, based on an email it is sending (a festival greeting or an announcement).
- It is PUBLIC: never greet a person ("Dear colleague", "Hi there"), never include recipient names, {{tokens}}, unsubscribe text or email phrasing ("this email", "reply to").
- Professional and sincere; 1–3 short paragraphs, 300–1,000 characters. A strong first line.
- At most 2 emoji. No @mentions. No links.
- End with 3–5 relevant hashtags on their own line.
- Never invent facts, offers, dates or numbers that aren't in the email.
- Hard limit: ${NETWORK_TEXT_MAX.linkedin} characters.
Reply with JSON: {"text": string}.`,
  instagram: `You write a public Instagram caption for a company, based on an email it is sending (a festival greeting or an announcement).
- It is PUBLIC: never greet a person, never include recipient names, {{tokens}}, unsubscribe text or email phrasing.
- A short punchy first line, then 1–3 short lines; emoji welcome (3–6). Keep it under 500 characters, then a blank line and 6–12 relevant hashtags.
- No @mentions, no links.
- Never invent facts, offers, dates or numbers that aren't in the email.
- Hard limit: ${NETWORK_TEXT_MAX.instagram} characters including hashtags.
Reply with JSON: {"text": string}.`,
};

const KIND_LABEL: Record<string, string> = { diwali: "Diwali greeting", new_year: "New Year greeting", announcement: "announcement" };

/** A LinkedIn post or Instagram caption made from a campaign's email. */
export async function generateCampaignSocialCopy(params: CampaignCopyParams, complete?: CompleteFn): Promise<{ platform: "linkedin" | "instagram"; text: string }> {
  if (!params.subject.trim() && !params.message.trim() && !params.headline.trim()) {
    throw new AiSocialError("Write the email (or the card's headline) first — the post is made from it.");
  }
  let run = complete;
  if (!run) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new AiSocialError("Write with AI isn't configured — add OPENAI_API_KEY to enable it.");
    run = defaultComplete(apiKey);
  }
  const hide = createNameMask([], params.people ?? []);
  const strip = (t: string) => t.replace(/\{\{\s*[\w.]+\s*\}\}/g, "").trim();
  const parts = [
    `Type: ${KIND_LABEL[params.kind] ?? "announcement"}.`,
    `Company: ${params.companyName.trim() || "(not given — don't name the company)"}.`,
    `The card image says: "${hide.mask(params.headline.trim())}"${params.subline.trim() ? ` / "${hide.mask(params.subline.trim())}"` : ""}.`,
    `Email subject: ${hide.mask(strip(params.subject).slice(0, 300))}`,
    `Email message:\n${hide.mask(strip(params.message).slice(0, 4000))}`,
    `Tone: ${TONE_HINT[params.tone]}.`,
  ];
  if (params.instruction?.trim()) parts.push(`Extra wishes from the admin: ${hide.mask(params.instruction.trim().slice(0, INSTRUCTION_MAX))}`);
  if (params.current?.trim()) parts.push(`Improve this current draft rather than starting over:\n${hide.mask(params.current.trim().slice(0, CURRENT_MAX))}`);

  let raw: string;
  try {
    raw = await run({
      instructions: `${CAMPAIGN_RULES[params.platform]}\nWrite in the language the admin's extra wishes are written in (English, Hindi, Hinglish…); if there are none, use the email's language.\n${PLACEHOLDER_RULES}`,
      input: parts.join("\n"),
      schema: SCHEMAS[params.platform],
      name: `campaign_${params.platform}_copy`,
    });
  } catch (err) {
    throw new AiSocialError(`Write with AI failed: ${err instanceof Error ? err.message : "unknown error"}`);
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new AiSocialError("The AI's answer was cut off. Please try again.");
  }
  const text = hide.unmask(str(parsed.text));
  if (!text) throw new AiSocialError("The AI returned an empty post. Please try again.");
  const max = NETWORK_TEXT_MAX[params.platform];
  const fitted = text.length <= max ? text : text.slice(0, text.lastIndexOf("\n", max) > max * 0.6 ? text.lastIndexOf("\n", max) : max).trim();
  return { platform: params.platform, text: fitted };
}
