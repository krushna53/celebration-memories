"use client";

import { useState, useTransition } from "react";
import { openWeddingAdmin } from "./guided-actions";

/** Opens the EveryMoment admin (guest list, RSVPs, invites, memories) on the couple's wedding. */
export function OpenAdminButton({ eventId }: { eventId: string }) {
  const [error, setError] = useState("");
  const [opening, startOpening] = useTransition();
  return <div>
    <button type="button" disabled={opening} className="inline-flex min-h-11 items-center rounded-lg border border-[#70252b] px-4 font-semibold text-[#70252b] disabled:opacity-50"
      onClick={() => startOpening(async () => {
        const result = await openWeddingAdmin(eventId);
        if (result.success) window.location.assign(result.href);
        else setError(result.error);
      })}>
      {opening ? "Opening…" : "Manage guests & RSVPs"}
    </button>
    {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
  </div>;
}
