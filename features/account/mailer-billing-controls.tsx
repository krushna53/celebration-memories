"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";

import { startMailerCheckout, refreshMailerPayment } from "./mailer-billing-actions";
import { MAILER_PLANS, PERIOD_DAYS, formatRupees, type MailerPlan } from "@/lib/mailer/plans";
import { CALLING_CODES, countryFlag, checkoutPhone } from "@/lib/phone-countries";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countries = Object.keys(CALLING_CODES).sort((a, b) => (regionNames.of(a) ?? a).localeCompare(regionNames.of(b) ?? b));

type CashfreeWindow = Window & {
  Cashfree?: (options: { mode: string }) => {
    checkout: (options: { paymentSessionId: string; redirectTarget: string }) => Promise<{ error?: { message?: string } }>;
  };
};

/** Pay for one month of a Mailer plan with Cashfree (opens Cashfree's own payment page). */
export function MailerCheckoutForm({ plan, initialCountry = "IN", renewing }: { plan: MailerPlan; initialCountry?: string; renewing: boolean }) {
  const [country, setCountry] = useState(CALLING_CODES[initialCountry] ? initialCountry : "IN");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const p = MAILER_PLANS[plan];

  return (
    <>
      <Script
        src="https://sdk.cashfree.com/js/v3/cashfree.js"
        onReady={() => setReady(true)}
        onError={() => setError("Checkout could not load. Refresh or try another browser.")}
      />
      <form
        id="checkout"
        className="space-y-4 rounded-2xl border-2 border-gold-500 bg-white p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const result = await startMailerCheckout(plan, checkoutPhone(country, phone));
            if (result.error || !result.sessionId) throw new Error(result.error || "Could not start checkout.");
            const sdk = (window as CashfreeWindow).Cashfree;
            if (!sdk) throw new Error("Checkout is still loading. Please try again.");
            const response = await sdk({ mode: result.environment! }).checkout({ paymentSessionId: result.sessionId, redirectTarget: "_self" });
            if (response?.error) throw new Error(response.error.message || "Payment was not completed. You can try again.");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not open checkout.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 className="font-display text-xl">
          {renewing ? "Renew" : "Buy"} {p.name} — {formatRupees(p.amountPaise)} / month
        </h2>
        <p className="text-sm text-navy-700">
          {PERIOD_DAYS} days of the {p.name} plan, added after the days you have left. No auto-debit — you renew each month yourself.
        </p>
        <div>
          <label htmlFor="mailer-checkout-phone" className="block text-sm">
            Mobile number
          </label>
          <div className="mt-2 flex min-w-0 gap-2">
            <select
              aria-label="Country and calling code"
              autoComplete="country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-32 min-w-0 rounded-lg border bg-white p-3 sm:w-48"
            >
              {countries.map((code) => (
                <option key={code} value={code}>
                  {countryFlag(code)} +{CALLING_CODES[code]} · {regionNames.of(code)}
                </option>
              ))}
            </select>
            <input
              id="mailer-checkout-phone"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="Mobile number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border p-3"
              maxLength={25}
            />
          </div>
        </div>
        <button disabled={busy || !ready} className="rounded-full bg-gold-500 px-6 py-3 font-semibold text-white disabled:opacity-50">
          {busy ? "Opening checkout…" : !ready ? "Loading checkout…" : `Pay ${formatRupees(p.amountPaise)}`}
        </button>
        <p className="text-xs text-navy-700/70">Secure payment via Cashfree · Charged in INR, GST included</p>
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </form>
    </>
  );
}

export function MailerPaymentStatusButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <div className="mt-2">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMessage("");
          const r = await refreshMailerPayment(id);
          if (r.error) setMessage(r.error);
          else router.refresh();
          setBusy(false);
        }}
        className="rounded-lg border px-3 py-1.5 text-sm"
      >
        {busy ? "Checking…" : "Check payment status"}
      </button>
      {message ? <p className="mt-1 text-sm text-red-700">{message}</p> : null}
    </div>
  );
}
