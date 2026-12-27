"use client";

import { useState } from "react";

import type { PlanAutopay } from "@/lib/mailer/autopay";
import { mailerPlan, planEndsLabel } from "@/lib/mailer/plans";
import { useMailer } from "@/features/mailer/mailer-provider";
import { Card, dangerButton, ErrorText, Modal, secondaryButton } from "@/features/mailer/components/ui";

/** The monthly automatic payment, and turning it off. */
export function AutopayCard({ autopay, paidUntil, onStopped }: { autopay: PlanAutopay; paidUntil: string | null; onStopped: (message: string) => void }) {
  const { run } = useMailer();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = mailerPlan(autopay.plan);
  const amount = `₹${autopay.amountInr.toLocaleString("en-IN")}`;

  async function stop() {
    setBusy(true);
    setError(null);
    const r = await run((repo) => repo.stopAutopay());
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setAsking(false);
    onStopped(r.value === "off" ? "Automatic payments are off." : "Automatic payments are being turned off. Cashfree hasn't confirmed it yet, so we'll keep asking until it does.");
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-medium text-navy-950">Automatic payments {autopay.state === "on" ? "are on" : "are paused"}</h2>
          <p className="mt-1 text-sm text-navy-700/75">
            {amount} every month for {plan.label}.{autopay.state === "on" && autopay.nextChargeAt ? ` Next payment around ${planEndsLabel(autopay.nextChargeAt)}.` : ""}
          </p>
          {autopay.state === "paused" ? <p className="mt-1 text-sm text-red-700">Nothing is being paid. Resume it in your UPI app or with your bank, or turn it off here.</p> : null}
        </div>
        <button type="button" onClick={() => setAsking(true)} className={secondaryButton}>
          Turn off
        </button>
      </div>
      {asking ? (
        <Modal title="Turn off automatic payments?" onClose={() => setAsking(false)}>
          <p className="text-sm text-navy-700/80">
            {paidUntil ? `You keep ${plan.label} until ${planEndsLabel(paidUntil)}. After that you move to Free, but keep your contacts and campaigns.` : "Nothing more is taken from your account."}
          </p>
          <div className="mt-3">
            <ErrorText>{error}</ErrorText>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setAsking(false)} className={secondaryButton}>
              Keep them on
            </button>
            <button type="button" disabled={busy} onClick={stop} className={dangerButton}>
              {busy ? "Turning off..." : "Turn off"}
            </button>
          </div>
        </Modal>
      ) : null}
    </Card>
  );
}
