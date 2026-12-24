"use client";

import { useEffect, useRef, useState } from "react";
import { saveGardenAction, startGardenDraftAction } from "@/features/sacred-garden/guided-actions";

/**
 * A website card's "Pay" (as ContinueWithDesign is for an invitation design): keeps the couple's website in this
 * design as their draft, then sign-in and payment follow on their account page.
 */
export function ContinueWithWebsite({ form }: { form: Record<string, string> }) {
  const [error, setError] = useState("");
  const started = useRef(false);

  async function save() {
    setError("");
    try {
      const draft = await startGardenDraftAction();
      const saved = draft.success ? await saveGardenAction(null, form) : draft;
      if (saved.success) window.location.assign("/account/weddings/resume?for=website");
      else setError(saved.error);
    } catch {
      setError("Your website could not be saved. Try again.");
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void save();
    // Runs once when the page opens; the retry button calls save() again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return error
    ? <div className="mt-6 space-y-3">
      <p role="alert" className="text-red-800">{error}</p>
      <button type="button" onClick={save} className="min-h-11 rounded-lg bg-[#70252b] px-4 font-semibold text-white">Try again</button>
    </div>
    : <p className="mt-6 animate-pulse text-stone-700" role="status">Saving your website with this design…</p>;
}
