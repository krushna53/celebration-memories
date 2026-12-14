"use client";

import { useState, useTransition } from "react";

import { answerConnectionAction } from "@/features/chatgpt-app/consent-actions";

/** Allow / Deny for one authorization request; both end in a redirect back to the app on success. */
export function ConsentButtons({ authorizationId, canAllow }: { authorizationId: string; canAllow: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const answer = (allow: boolean) =>
    startTransition(async () => {
      setError(null);
      const result = await answerConnectionAction(authorizationId, allow);
      if (result && !result.success) setError(result.error);
    });

  return (
    <div className="mt-6 space-y-3">
      {canAllow ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => answer(true)}
          className="tap-target w-full rounded-lg bg-gold-500 px-4 py-2.5 text-sm font-medium text-navy-950 transition-luxury duration-200 hover:brightness-110 disabled:opacity-60"
        >
          {pending ? "Connecting…" : "Allow"}
        </button>
      ) : null}
      <button
        type="button"
        disabled={pending}
        onClick={() => answer(false)}
        className="tap-target w-full rounded-lg border border-navy-950/15 px-4 py-2.5 text-sm font-medium text-navy-950 hover:bg-navy-950/5 disabled:opacity-60"
      >
        {canAllow ? "Don't allow" : "Cancel"}
      </button>
      {error ? (
        <p className="text-sm font-medium text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
