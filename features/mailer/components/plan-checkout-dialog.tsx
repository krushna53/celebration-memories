"use client";

import Script from "next/script";
import { useState } from "react";

import { autopayTerms } from "@/lib/mailer/autopay";
import { mailerPlan, paidUntilAfter, planEndsLabel, type MailerPlanId, type MailerPlanUsage } from "@/lib/mailer/plans";
import { cn } from "@/lib/utils";
import { useMailer } from "@/features/mailer/mailer-provider";
import { ErrorText, Field, inputClasses, Modal, primaryButton, secondaryButton } from "@/features/mailer/components/ui";

type CheckoutResult = Promise<{ error?: { message?: string } } | undefined>;
type CashfreeWindow = Window & {
  Cashfree?: (config: { mode: string }) => {
    checkout(options: { paymentSessionId: string; redirectTarget: "_self" }): CheckoutResult;
    subscriptionsCheckout(options: { subsSessionId: string; redirectTarget: "_self" }): CheckoutResult;
  };
};

const inr = (value: number) => `₹${value.toLocaleString("en-IN")}`;

function Choice({ checked, onChange, title, children }: { checked: boolean; onChange: () => void; title: string; children: React.ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer gap-3 rounded-xl border p-3", checked ? "border-gold-500 bg-gold-500/[0.06]" : "border-navy-950/12")}>
      <input type="radio" name="pc-how" checked={checked} onChange={onChange} className="mt-1 accent-gold-500" />
      <span>
        <span className="block text-sm font-medium text-navy-950">{title}</span>
        <span className="block text-xs text-navy-700/75">{children}</span>
      </span>
    </label>
  );
}

/**
 * Pay for a plan: every month automatically, or one month. Cashfree's page
 * opens in this tab and comes back to Plan & usage.
 */
export function PlanCheckoutDialog({ planId, usage, onClose }: { planId: MailerPlanId; usage: MailerPlanUsage; onClose: () => void }) {
  const { run } = useMailer();
  // While automatic payments are on, the same plan can get an extra month, and another plan replaces them.
  const only = !usage.autopayReady || usage.autopay?.plan === planId ? "once" : usage.autopay ? "auto" : null;
  const [how, setHow] = useState<"once" | "auto">(only ?? "auto");
  const [phone, setPhone] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plan = mailerPlan(planId);
  const price = inr(plan.priceInr);
  const current = mailerPlan(usage.plan);
  const switching = usage.paidUntil !== null && current.id !== plan.id;
  const record = { plan: usage.plan, paidUntil: usage.paidUntil };
  const until = planEndsLabel(paidUntilAfter(record, plan.id, Date.now()));
  const terms = autopayTerms(record, plan.id, Date.now());
  const starts = planEndsLabel(terms.firstChargeAt);
  const strong = "font-medium text-navy-950";

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    const sdk = (window as CashfreeWindow).Cashfree;
    if (!sdk) return setError("The payment page is still loading. Try again in a moment.");
    setBusy(true);
    setError(null);
    const started = await run((repo) => (how === "auto" ? repo.startAutopay(plan.id, phone, terms.payNowInr) : repo.startPlanCheckout(plan.id, phone)));
    if (!started.ok) {
      setBusy(false);
      return setError(started.error);
    }
    try {
      const { environment, sessionId } = started.value;
      const cashfree = sdk({ mode: environment });
      const response = await (how === "auto" ? cashfree.subscriptionsCheckout({ subsSessionId: sessionId, redirectTarget: "_self" }) : cashfree.checkout({ paymentSessionId: sessionId, redirectTarget: "_self" }));
      if (response?.error) setError(response.error.message ?? "The payment wasn't completed.");
    } catch {
      setError("Couldn't open the payment page. Please try again.");
    }
    setBusy(false);
  }

  return (
    <Modal title={`${plan.label} plan — ${price} a month`} onClose={onClose}>
      <Script src="https://sdk.cashfree.com/js/v3/cashfree.js" onReady={() => setReady(true)} onError={() => setError("The payment page couldn't load. Refresh and try again.")} />
      <form onSubmit={pay} className="space-y-4">
        {only ? null : (
          <fieldset className="space-y-2">
            <legend className="sr-only">How to pay</legend>
            <Choice checked={how === "auto"} onChange={() => setHow("auto")} title="Pay automatically every month">
              By UPI Autopay or card. Turn it off whenever you like.
            </Choice>
            <Choice checked={how === "once"} onChange={() => setHow("once")} title="Pay for one month">
              It doesn&rsquo;t renew by itself.
            </Choice>
          </fieldset>
        )}
        <ul className="space-y-1 text-sm text-navy-700/80">
          {how === "once" ? (
            <li>
              Runs until <strong className={strong}>{until}</strong>.
            </li>
          ) : terms.paysMonth ? (
            <li>
              You pay <strong className={strong}>{inr(terms.payNowInr)} today</strong>, then <strong className={strong}>{price} every month</strong> from {starts}, until you turn it off.
            </li>
          ) : (
            <li>
              You&rsquo;ve already paid for the coming days, so only {inr(terms.payNowInr)} is taken today to set this up, and it&rsquo;s refunded. Then you pay <strong className={strong}>{price} every month</strong> from {starts}, until you turn it off.
            </li>
          )}
          {switching ? <li>It starts straight away, and the days left on {current.label} are converted by price and included.</li> : null}
          {how === "auto" && usage.autopay ? <li>This replaces your automatic payment for {mailerPlan(usage.autopay.plan).label}.</li> : null}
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
            {busy ? "Opening payment..." : how === "auto" ? `Pay ${inr(terms.payNowInr)} and turn on` : `Pay ${price}`}
          </button>
        </div>
        <p className="text-xs text-navy-700/60">Secure payment by Cashfree.</p>
      </form>
    </Modal>
  );
}
