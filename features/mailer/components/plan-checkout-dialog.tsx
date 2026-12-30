"use client";

import Script from "next/script";
import { useEffect, useState } from "react";

import { checkoutPhone } from "@/lib/phone-countries";
import { cn } from "@/lib/utils";
import { mailerPlan, paidUntilAfter, planEndsLabel, type MailerPlanId, type MailerPlanUsage } from "@/lib/mailer/plans";
import { useMailer } from "@/features/mailer/mailer-provider";
import { CountryCodeSelect } from "@/features/mailer/components/country-code-select";
import { ErrorText, Field, inputClasses, Modal, primaryButton, secondaryButton } from "@/features/mailer/components/ui";

type CashfreeWindow = Window & {
  Cashfree?: (config: { mode: string }) => {
    checkout(options: { paymentSessionId: string; redirectTarget: "_self" }): Promise<{ error?: { message?: string } }>;
  };
};

/** Cashfree's script never reports a refused redirect, so a page that is still here after this long is told so. */
const REDIRECT_WAIT_MS = 20_000;
const SLOW_AFTER_MS = 8_000;

/** Pay for one month of a plan. Cashfree's page opens in this tab and comes back to Plan & usage. */
export function PlanCheckoutDialog({ planId, usage, onClose }: { planId: MailerPlanId; usage: MailerPlanUsage; onClose: () => void }) {
  const { run } = useMailer();
  const [country, setCountry] = useState("IN");
  const [phone, setPhone] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [busy]);

  const plan = mailerPlan(planId);
  const price = `₹${plan.priceInr.toLocaleString("en-IN")}`;
  const current = mailerPlan(usage.plan);
  const switching = usage.paidUntil !== null && current.id !== plan.id;
  const until = planEndsLabel(paidUntilAfter({ plan: usage.plan, paidUntil: usage.paidUntil }, plan.id, Date.now()));

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    const sdk = (window as CashfreeWindow).Cashfree;
    if (!sdk) return setError("The payment page is still loading. Try again in a moment.");
    const fullPhone = checkoutPhone(country, phone);
    if (fullPhone.startsWith("+91") && !/^\+91\d{10}$/.test(fullPhone)) return setError("Enter a 10-digit mobile number.");
    setBusy(true);
    setError(null);
    const started = await run((repo) => repo.startPlanCheckout(plan.id, fullPhone), { reload: false });
    if (!started.ok) {
      setBusy(false);
      return setError(started.error);
    }
    try {
      const response = await Promise.race([
        sdk({ mode: started.value.environment }).checkout({ paymentSessionId: started.value.sessionId, redirectTarget: "_self" }),
        new Promise<"stuck">((resolve) => setTimeout(() => resolve("stuck"), REDIRECT_WAIT_MS)),
      ]);
      if (response === "stuck") setError("Cashfree's payment page didn't open. You haven't been charged. Please try again.");
      else if (response?.error) setError(response.error.message ?? "The payment wasn't completed.");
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
        <Field label="Mobile number" htmlFor="pc-phone">
          <div className="flex gap-2">
            <CountryCodeSelect value={country} onChange={setCountry} />
            <input id="pc-phone" aria-describedby="pc-phone-why" type="tel" autoComplete="tel-national" required maxLength={25} placeholder="98765 43210" className={cn(inputClasses, "min-w-0 flex-1")} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <p id="pc-phone-why" className="mt-1.5 text-xs text-navy-700/70">
            <strong className="font-medium text-navy-950">Why we ask:</strong> Cashfree, our payment partner, needs a mobile number to open your payment. We keep it with your payment record.
          </p>
        </Field>
        <div className="flex items-center gap-4 rounded-xl border border-navy-950/10 bg-ivory-50 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/cashfree-logo.svg" alt="Cashfree Payments" width={118} height={20} className="h-5 w-auto shrink-0" />
          <p className="text-xs text-navy-700/75">Next, you&rsquo;ll go to Cashfree&rsquo;s secure payment page. You&rsquo;ll come back here once you&rsquo;ve paid.</p>
        </div>
        {slow ? (
          <p role="status" className="text-sm text-navy-700/75">
            This is taking longer than usual. Please keep this page open.
          </p>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !ready} className={primaryButton}>
            {busy ? "Taking you to Cashfree..." : `Pay ${price}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
