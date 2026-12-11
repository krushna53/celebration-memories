"use client";

import { useState, useTransition } from "react";

import { revokeConnectedAppAction } from "@/features/chatgpt-app/connected-apps-actions";

export function DisconnectButton({ clientId, name }: { clientId: string; name: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="text-right">
      <button
        type="button"
        disabled={pending}
        aria-label={`Disconnect ${name}`}
        onClick={() =>
          startTransition(async () => {
            if (!window.confirm(`Disconnect ${name}? It will lose access to your EveryMoment account.`)) return;
            const result = await revokeConnectedAppAction(clientId);
            setError(result.success ? null : result.error);
          })
        }
        className="rounded-lg border border-navy-950/15 px-3 py-1.5 text-sm text-navy-950 hover:bg-navy-950/5 disabled:opacity-60"
      >
        {pending ? "Disconnecting…" : "Disconnect"}
      </button>
      {error ? (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
