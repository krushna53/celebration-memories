"use client";

import { useState } from "react";

import type { EraseResult } from "@/lib/mailer/privacy";
import { useMailer } from "@/features/mailer/mailer-provider";
import { dangerButton, ErrorText, Modal, primaryButton, secondaryButton } from "@/features/mailer/components/ui";

/** Confirms, then erases one person everywhere and says what's left to do by hand. */
export function ErasePersonDialog({ name, email, onClose }: { name: string; email: string; onClose: () => void }) {
  const { data, run } = useMailer();
  // Read once: erasing changes the data this dialog is drawn from.
  const [alreadyOut] = useState(() => (data.optOuts ?? []).some((o) => o.email === email));
  const [doNotEmail, setDoNotEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<EraseResult | null>(null);

  async function erase() {
    setBusy(true);
    const result = await run((repo) => repo.erasePerson(email, { doNotEmail }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setDone(result.value);
  }

  if (done) {
    return (
      <Modal title="Person deleted" onClose={onClose}>
        <p className="text-sm text-navy-700/80">
          {name}&rsquo;s details are gone from contacts, lists, sent campaigns and logs.
          {alreadyOut || doNotEmail ? " Only their email address is kept, on your do-not-email list." : ""}
        </p>
        {done.livePosts.length > 0 ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-medium">These public posts name them. Delete them on LinkedIn or Instagram yourself:</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {done.livePosts.map((l) => (
                <li key={l} className="[overflow-wrap:anywhere]">
                  {l.startsWith("https://") ? (
                    <a href={l} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                      {l}
                    </a>
                  ) : (
                    l
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className={primaryButton}>
            Done
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={`Delete ${name}?`} onClose={onClose}>
      <p className="text-sm text-navy-700/80">
        This removes their details from contacts, lists, sent campaigns and logs. Campaign totals stay the same. It can&rsquo;t be undone.
      </p>
      {alreadyOut ? (
        <p className="mt-3 text-sm text-navy-700/80">They&rsquo;ve opted out, so their email address stays on your do-not-email list.</p>
      ) : (
        <label className="mt-3 flex items-start gap-2 text-sm text-navy-950">
          <input type="checkbox" checked={doNotEmail} onChange={(e) => setDoNotEmail(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-gold-500)]" />
          Never email {email} again (keeps only this address)
        </label>
      )}
      <div className="mt-3">
        <ErrorText>{error}</ErrorText>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button type="button" onClick={erase} disabled={busy} className={dangerButton}>
          {busy ? "Deleting..." : "Delete permanently"}
        </button>
      </div>
    </Modal>
  );
}
