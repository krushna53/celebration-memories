"use client";

import Script from "next/script";
import { useState } from "react";

import { mailerPlan, paidUntilAfter, planEndsLabel, type MailerPlanId, type MailerPlanUsage } from "@/lib/mailer/plans";
import { useMailer } from "@/features/mailer/mailer-provider";
import { ErrorText, Field, inputClasses, Modal, primaryButton, secondaryButton } from "@/features/mailer/components/ui";

type CashfreeWindow = Window & {
  Cashfree?: (config: { mode: string }) => {
    checkout(options: { paymentSessionId: string; redirectTarget: "_self" }): Promise<{ error?: { message?: string } }>;
  };
};

/** Pay for one month of a plan. Cashfree's page opens in this tab and comes back to Plan & usage. */
export function PlanCheckoutDialog({ planId, usage, onClose }: { planId: MailerPlanId; usage: MailerPlanUsage; onClose: () => void }) {
  const { run } = useMailer();
  const [phone, setPhone] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plan = mailerPlan(planId);
  const price = `₹${plan.priceInr.toLocaleString("en-IN")}`;
  const current = mailerPlan(usage.plan);
  const switching = usage.paidUntil !== null && current.id !== plan.id;
  const until = planEndsLabel(paidUntilAfter({ plan: usage.plan, paidUntil: usage.paidUntil }, plan.id, Date.now()));

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    const sdk = (window as CashfreeWindow).Cashfree;
    if (!sdk) return setError("The payment page is still loading. Try again in a moment.");
    setBusy(true);
    setError(null);
    const started = await run((repo) => repo.startPlanCheckout(plan.id, phone));
    if (!started.ok) {
      setBusy(false);
      return setError(started.error);
    }
    try {
      const response = await sdk({ mode: started.value.environment }).checkout({ paymentSessionId: started.value.sessionId, redirectTarget: "_self" });
      if (response?.error) setError(response.error.message ?? "The payment wasn't completed.");
    } catch {
      setError("Couldn't open the payment page. Please try again.");
    }
    setBusy(false);
  }

  return (
    <Modal title={`${plan.label} plan — ${price} for one month`} onClose={onClose}>
      <Script src="https://sdk.cashfree.com/js/v3/cashfree.js" onReady={() => setReady(true)} onError={() => setError("The payment page couldn't load. Refresh and try again.")} />
      <form onSubmit={pay} className="space-y-4">
        <ul className="space-y-1 text-sm text-navy-700/80">
          <li>
            Runs until <strong className="font-medium text-navy-950">{until}</strong>.
          </li>
          {switching ? <li>It starts straight away, and the days left on {current.label} are converted by price and included.</li> : null}
          <li>You pay once. It doesn&rsquo;t renew by itself.</li>
          {plan.resend === "own" ? <li>You also need your own Resend account, which you pay for separately.</li> : null}
        </ul>
        <Field label="Mobile number" hint="(for the payment)" htmlFor="pc-phone">
          <input id="pc-phone" type="tel" autoComplete="tel" required maxLength={25} placeholder="98765 43210" className={inputClasses} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !ready} className={primaryButton}>
            {busy ? "Opening payment..." : `Pay ${price}`}
          </button>
        </div>
        <p className="text-xs text-navy-700/60">Secure payment by Cashfree.</p>
      </form>
    </Modal>
  );
}
