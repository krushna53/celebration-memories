import { z } from "zod";

import type { AssistantOffer } from "@/lib/assistant/offers";

export const MAX_MESSAGE = 1_000;
export const MAX_TURNS = 12;

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantReply {
  reply: string;
  offers: AssistantOffer[];
  suggestions: string[];
  /** Set when a person should take over: a short subject for the WhatsApp message. */
  handoff: string | null;
}

export const chatRequestSchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4_000) }))
    .min(1).max(60)
    .refine((m) => m.at(-1)!.role === "user" && m.at(-1)!.content.length <= MAX_MESSAGE),
});

function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2) n = n > 4 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return sum % 10 === 0;
}

/** Takes card numbers and codes out before a message leaves for the AI provider. */
export function removeSecrets(text: string): string {
  return text
    .replace(/\d(?:[ -]?\d){12,18}/g, (match) => (passesLuhn(match.replace(/\D/g, "")) ? "[card number removed]" : match))
    .replace(/\b(otp|cvv|cvc|pin|password|passcode)\b(\s*(?:is|no\.?|number|code|:|=|-)*\s*)\S*\d\S*/gi, "$1 [removed]");
}
