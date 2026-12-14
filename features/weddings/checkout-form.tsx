"use client";

import Script from "next/script";
import { useState } from "react";
import { weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";
import { startWeddingCheckout } from "./checkout-actions";

type CashfreeWindow = Window & {
  Cashfree?: (config: { mode: "production" }) => {
    checkout(options: { paymentSessionId: string; redirectTarget: "_self" }): Promise<{ error?: { message?: string } }>;
  };
};

export function WeddingCheckoutForm({ design }: { design: string }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  return <>
    <Script src="https://sdk.cashfree.com/js/v3/cashfree.js" onReady={() => setReady(true)}
      onError={() => setMessage("The Cashfree checkout could not load.")} />
    <form className="mt-6 space-y-3" onSubmit={async (event) => {
      event.preventDefault();
      const input = new FormData(event.currentTarget);
      const sdk = (window as CashfreeWindow).Cashfree;
      if (!sdk) return setMessage("Cashfree is still loading. Try again.");
      setBusy(true);
      setMessage("");
      try {
        const result = await startWeddingCheckout(design, String(input.get("phone") ?? ""));
        if (!result.sessionId) return setMessage(result.error ?? "Could not open checkout.");
        const response = await sdk({ mode: "production" }).checkout({ paymentSessionId: result.sessionId, redirectTarget: "_self" });
        if (response?.error) setMessage(response.error.message ?? "Checkout could not be completed.");
      } catch {
        setMessage("Checkout could not be opened. Try again.");
      } finally {
        setBusy(false);
      }
    }}>
      <label className="grid gap-1 text-sm">Mobile number with country code
        <input name="phone" required type="tel" autoComplete="tel" maxLength={25}
          className="w-full rounded-lg border border-stone-300 px-3 py-2" placeholder="+91" />
      </label>
      <button className="rounded-lg bg-[#70252b] px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={!ready || busy}>
        {busy ? "Opening checkout…" : `Pay ${weddingPublicationPriceLabelFor(design)} with Cashfree`}
      </button>
      {message && <p role="alert" className="text-sm text-red-800">{message}</p>}
    </form>
  </>;
}
