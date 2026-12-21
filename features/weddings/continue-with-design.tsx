"use client";

import { useEffect, useRef, useState } from "react";
import { readStoredWeddingDraft, saveWeddingDraft, storeWeddingDraft } from "@/features/wedding-preview/draft-storage";
import type { PreviewDraft } from "@/features/wedding-preview/model";

/**
 * A design card's "Pay": take the couple's edits from the editor (or the demo details if they
 * never opened it), switch them to this design, save them as their own invitation and move on.
 */
export function ContinueWithDesign({ fallback, design }: { fallback: PreviewDraft; design: Record<string, string> }) {
  const [error, setError] = useState("");
  const started = useRef(false);

  function save() {
    setError("");
    const stored = readStoredWeddingDraft() ?? { draft: fallback, rsvpQuestions: "" };
    const next = { ...stored, draft: { ...stored.draft, fields: { ...stored.draft.fields, ...design } } };
    storeWeddingDraft(next);
    saveWeddingDraft({ ...next, keepArtwork: true })
      .then((url) => window.location.assign(url))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not save the invitation."));
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    save();
    // Runs once when the page opens; the retry button calls save() again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return error
    ? <div className="mt-6 space-y-3">
      <p role="alert" className="text-red-800">{error}</p>
      <button type="button" onClick={save} className="min-h-11 rounded-lg bg-[#70252b] px-4 font-semibold text-white">Try again</button>
    </div>
    : <p className="mt-6 animate-pulse text-stone-700" role="status">Saving your invitation with this design…</p>;
}
