"use client";

import { useState, useTransition } from "react";
import { slugify } from "@/lib/slug";
import { publishGuidedWedding } from "./guided-actions";

/** After payment: the couple picks their invitation's web address and makes it live. */
export function GuidedPublishForm({ eventId, suggestion }: { eventId: string; suggestion: string }) {
  const [slug, setSlug] = useState(suggestion);
  const [error, setError] = useState("");
  const [publishing, startPublishing] = useTransition();
  const address = slugify(slug) || "your-names";

  return (
    <form className="mt-6 space-y-3" onSubmit={(event) => {
      event.preventDefault();
      setError("");
      startPublishing(async () => {
        const result = await publishGuidedWedding(eventId, slug);
        if (result.success) window.location.assign(`/events/${result.slug}`);
        else setError(result.error);
      });
    }}>
      <label className="grid gap-1 text-sm font-medium">Choose your invitation&rsquo;s web address
        <span className="flex items-center rounded-lg border border-stone-300 bg-white focus-within:ring-2 focus-within:ring-[#70252b]">
          <span className="whitespace-nowrap pl-3 text-stone-500">everymoment.in/events/</span>
          <input name="slug" required minLength={3} maxLength={80} value={slug} autoCapitalize="none" spellCheck={false}
            onChange={(event) => setSlug(event.target.value)} className="min-w-0 flex-1 rounded-r-lg px-1 py-2 outline-none" />
        </span>
      </label>
      <p className="break-all text-sm text-stone-600">Guests will open everymoment.in/events/{address}</p>
      <button className="min-h-11 rounded-lg bg-[#70252b] px-5 font-semibold text-white disabled:opacity-50" disabled={publishing}>
        {publishing ? "Publishing…" : "Publish my invitation"}
      </button>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </form>
  );
}
