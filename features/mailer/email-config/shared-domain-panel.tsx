"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";

import type { SharedDomainView } from "@/types/mailer-email-config";
import type { sharedDomainAction } from "@/features/mailer/email-config/actions";
import { ErrorText, secondaryButton } from "@/features/mailer/components/ui";

/** EveryMoment sending: the DNS records a company adds to its domain, and whether they've been verified. */
export function SharedDomainPanel({ configId, load }: { configId: string; load: typeof sharedDomainAction }) {
  const [view, setView] = useState<SharedDomainView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let current = true;
    load(configId, false).then((r) => {
      if (!current) return;
      if (r.success) setView(r.data);
      else setError(r.error);
    });
    return () => {
      current = false;
    };
  }, [configId, load]);

  async function check() {
    setChecking(true);
    setError(null);
    const r = await load(configId, true);
    setChecking(false);
    if (r.success) setView(r.data);
    else setError(r.error);
  }

  if (!view && !error) {
    return (
      <p className="flex items-center gap-2 text-sm text-navy-700/60">
        <Loader2 size={15} className="animate-spin" /> Loading your domain...
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {view?.verified ? (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckCircle2 size={16} className="shrink-0" /> {view.domain} is verified.
        </p>
      ) : view ? (
        <p className="text-sm text-navy-700/70">
          Add these records where <strong>{view.domain}</strong>&rsquo;s DNS is managed, then check. Changes can take a few hours to show up.
        </p>
      ) : null}
      {view?.records.length ? (
        <ul className="space-y-2">
          {view.records.map((r) => (
            <li key={`${r.type}-${r.name}-${r.value}`} className="rounded-xl border border-navy-950/[0.07] px-3 py-2.5 text-xs">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-navy-950">
                <span className="font-medium">{r.type}</span>
                <code className="break-all">{r.name}</code>
                {r.priority !== null ? <span className="text-navy-700/70">Priority {r.priority}</span> : null}
                <span className={r.verified ? "ml-auto text-xs text-emerald-700" : "ml-auto text-xs text-amber-800"}>{r.verified ? "Verified" : "Not found yet"}</span>
              </p>
              <code className="mt-1 block break-all rounded bg-navy-950/[0.04] px-2 py-1 text-navy-700/80">{r.value}</code>
            </li>
          ))}
        </ul>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {view && !view.verified ? (
        <button type="button" onClick={check} disabled={checking} className={secondaryButton}>
          {checking ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Check my domain
        </button>
      ) : null}
    </div>
  );
}
