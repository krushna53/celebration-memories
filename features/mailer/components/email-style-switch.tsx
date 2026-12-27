"use client";

import { LayoutTemplate, Mail, TriangleAlert } from "lucide-react";

import type { EmailStyle } from "@/types/mailer";
import { cn } from "@/lib/utils";

/** Emoji in a subject line are one of the signals Gmail uses to file mail under Promotions. */
export function hasEmoji(text: string): boolean {
  return /\p{Extended_Pictographic}/u.test(text);
}

/**
 * "Designed" (the themed card) vs "Personal letter" (a plain email like a
 * person types — see renderEmail in lib/mailer/email-html.ts), with the tips
 * that matter for reaching Gmail's Primary tab.
 */
export function EmailStyleSwitch({
  value,
  onChange,
  subject,
}: {
  value: EmailStyle | undefined;
  onChange: (style: EmailStyle) => void;
  /** Checked for emoji while the personal style is on. */
  subject: string;
}) {
  const personal = value === "personal";
  const tab = (on: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
      on ? "bg-white text-navy-950 shadow-sm" : "text-navy-700/65 hover:text-navy-950",
    );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-navy-700/75">Email style</span>
        <div role="radiogroup" aria-label="Email style" className="inline-flex rounded-xl bg-navy-950/[0.05] p-1">
          <button type="button" role="radio" aria-checked={!personal} onClick={() => onChange("designed")} className={tab(!personal)}>
            <LayoutTemplate size={13} /> Designed
          </button>
          <button type="button" role="radio" aria-checked={personal} onClick={() => onChange("personal")} className={tab(personal)}>
            <Mail size={13} /> Personal letter
          </button>
        </div>
      </div>
      {personal ? (
        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-900">
          <p>
            A plain email, like one a person types — no header, colours or branding. It has the best chance of reaching Gmail&rsquo;s
            <b> Primary</b> tab (Gmail decides; nobody can guarantee it).
          </p>
          <p className="mt-1">
            Also: use a person&rsquo;s name as the sender name (e.g. &ldquo;Krushna (HR)&rdquo;), keep the subject short, and ask people to move your first email to Primary or reply once.
          </p>
        </div>
      ) : null}
      {personal && hasEmoji(subject) ? (
        <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <TriangleAlert size={14} className="mt-px shrink-0" /> The subject has emoji — remove them for a better chance of reaching Primary.
        </p>
      ) : null}
    </div>
  );
}
