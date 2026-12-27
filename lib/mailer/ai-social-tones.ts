/** Tones for "Write with AI" on the Publish page — shared by the page and the server (lib/mailer/ai-social.ts). */
export type CopyTone = "professional" | "warm" | "fun";

export const COPY_TONES: { tone: CopyTone; label: string }[] = [
  { tone: "professional", label: "Professional" },
  { tone: "warm", label: "Warm" },
  { tone: "fun", label: "Fun" },
];
