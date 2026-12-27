"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { LEGAL_VERSION } from "@/lib/legal";
import { acceptTermsAction } from "@/features/legal/actions";
import { Card, ErrorText, primaryButton } from "@/features/mailer/components/ui";

const link = "font-medium underline underline-offset-2";

/** Shown instead of the Event Mailer until this login has agreed to the current terms. */
export function AcceptTerms() {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const result = await acceptTermsAction(LEGAL_VERSION);
      if (result.success) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <h1 className="font-display text-xl text-navy-950">Before you use the Event Mailer</h1>
        <p className="mt-2 text-sm text-navy-700/80">
          Your company decides who to email and why. We send the emails for you, under our terms. Automatic emails that are already switched on keep going out.
        </p>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <label className="flex items-start gap-3 text-sm text-navy-950">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0" />
            <span>
              I agree to the{" "}
              <Link href="/terms" target="_blank" rel="noopener noreferrer" className={link}>
                Terms &amp; Conditions
              </Link>{" "}
              for my company, and I&rsquo;m allowed to do so.
            </span>
          </label>
          <p className="text-xs text-navy-700/60">
            The{" "}
            <Link href="/privacy" target="_blank" rel="noopener noreferrer" className={link}>
              Privacy Notice
            </Link>{" "}
            explains how we use personal data.
          </p>
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={!agreed || pending} className={primaryButton}>
            {pending ? "Saving..." : "Agree and continue"}
          </button>
        </form>
      </Card>
    </div>
  );
}
