"use client";

import { useState, useTransition } from "react";
import { openWeddingAdmin } from "./guided-actions";

const labels = { overview: "Manage guests & RSVPs", team: "Add family & team" } as const;

/**
 * Opens the EveryMoment admin on the couple's wedding: the overview (guest list, RSVPs, invites, memories), or the
 * Team page with its add form open, where the couple gives someone the same access they have.
 */
export function OpenAdminButton({ eventId, target = "overview" }: { eventId: string; target?: keyof typeof labels }) {
  const [error, setError] = useState("");
  const [opening, startOpening] = useTransition();
  return <div>
    <button type="button" disabled={opening} className="inline-flex min-h-11 items-center rounded-lg border border-[#70252b] px-4 font-semibold text-[#70252b] disabled:opacity-50"
      onClick={() => startOpening(async () => {
        const result = await openWeddingAdmin(eventId, target);
        if (result.success) window.location.assign(result.href);
        else setError(result.error);
      })}>
      {opening ? "Opening…" : labels[target]}
    </button>
    {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
  </div>;
}
