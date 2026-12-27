"use client";

import { useState } from "react";

import { formatMailerDate } from "@/lib/mailer/tokens";
import { campaignsToExpire, RETENTION_MONTHS, retentionCutoff } from "@/lib/mailer/privacy";
import { useMailer } from "@/features/mailer/mailer-provider";
import { Card, ErrorText, Field, inputClasses, primaryButton } from "@/features/mailer/components/ui";

const LABEL: Record<number, string> = { 0: "Keep everything", 12: "After 1 year", 24: "After 2 years", 36: "After 3 years" };

/** How long the Mailer remembers who got what. */
export function RetentionCard() {
  const { data, run } = useMailer();
  const saved = data.retentionMonths ?? 0;
  const [months, setMonths] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const cutoff = retentionCutoff(months, Date.now());
    if (cutoff) {
      const n = campaignsToExpire(data, cutoff);
      const now = n ? ` ${n} sent campaign${n === 1 ? "" : "s"} will lose ${n === 1 ? "its" : "their"} recipient list now.` : "";
      if (!window.confirm(`Delete sending records from before ${formatMailerDate(cutoff)}?${now} This can't be undone.`)) return;
    }
    setBusy(true);
    setMessage(null);
    const result = await run((repo) => repo.setRetention(months));
    setBusy(false);
    setError(result.ok ? null : result.error);
    if (result.ok) setMessage(months ? "Saved. Older records are deleted every day from now on." : "Saved. Nothing is deleted automatically.");
  }

  return (
    <Card>
      <h2 className="font-display text-xl text-navy-950">Delete old records automatically</h2>
      <p className="mt-1 text-sm text-navy-700/70">
        Deletes who each old campaign went to, old automatic-email logs and social drafts you never posted. Campaign totals, your contacts and the do-not-email list stay.
      </p>
      <div className="mt-4 flex max-w-md flex-wrap items-end gap-2">
        <Field label="Delete records" htmlFor="p-retention" className="min-w-[200px] flex-1">
          <select id="p-retention" className={inputClasses} value={months} onChange={(e) => { setMonths(Number(e.target.value)); setMessage(null); }}>
            {[0, ...RETENTION_MONTHS].map((m) => (
              <option key={m} value={m}>
                {LABEL[m]}
              </option>
            ))}
          </select>
        </Field>
        <button type="button" disabled={busy || months === saved} onClick={() => void save()} className={primaryButton}>
          Save
        </button>
      </div>
      <p role="status" className="mt-3 text-sm text-navy-700/80 empty:hidden">
        {message}
      </p>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
