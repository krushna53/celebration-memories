"use client";

import Script from "next/script";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { startTokenCheckoutAction } from "@/features/admin/video-tokens/actions";
import { tokensLabel, VIDEO_TOKEN_PACKS, type VideoTokenPack } from "@/lib/video-tokens";

type CashfreeWindow = Window & {
  Cashfree?: (config: { mode: string }) => {
    checkout(options: { paymentSessionId: string; redirectTarget: "_self" }): Promise<{ error?: { message?: string } }>;
  };
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Pick a pack and pay. Cashfree's page opens in this tab and comes back to /admin/video-tokens. */
export function TokenPacks() {
  const [packId, setPackId] = useState<VideoTokenPack["id"]>("medium");
  const [phone, setPhone] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pack = VIDEO_TOKEN_PACKS.find((p) => p.id === packId)!;

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    const sdk = (window as CashfreeWindow).Cashfree;
    if (!sdk) return setError("The payment page is still loading. Try again in a moment.");
    setBusy(true);
    setError(null);
    try {
      const started = await startTokenCheckoutAction(packId, phone);
      if (!started.success) return setError(started.error);
      const response = await sdk({ mode: started.data.environment }).checkout({ paymentSessionId: started.data.sessionId, redirectTarget: "_self" });
      if (response?.error) setError(response.error.message ?? "The payment wasn't completed.");
    } catch {
      setError("Couldn't open the payment page. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={pay}>
      <Script src="https://sdk.cashfree.com/js/v3/cashfree.js" onReady={() => setReady(true)} onError={() => setError("The payment page couldn't load. Refresh and try again.")} />
      <fieldset>
        <legend className="text-sm font-medium text-navy-950">Choose a pack</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {VIDEO_TOKEN_PACKS.map((p) => (
            <label
              key={p.id}
              className="cursor-pointer rounded-xl border border-navy-950/15 bg-white p-4 has-[:checked]:border-navy-950 has-[:checked]:ring-1 has-[:checked]:ring-navy-950 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-navy-950"
            >
              <input type="radio" name="pack" value={p.id} checked={p.id === packId} onChange={() => setPackId(p.id)} className="sr-only" />
              <span className="block font-display text-lg text-navy-950">{tokensLabel(p.tokens)}</span>
              <span className="block text-sm text-navy-950">{rupees(p.priceInr)}</span>
              <span className="mt-1 block text-xs text-navy-700">About {rupees(Math.round(p.priceInr / p.tokens))} a token</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="mt-4 block max-w-xs text-sm text-navy-950">
        Mobile number (for the payment)
        <input
          type="tel"
          autoComplete="tel"
          required
          maxLength={25}
          placeholder="98765 43210"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="mt-1 w-full rounded-lg border border-navy-950/20 bg-white px-3 py-2 text-base text-navy-950 focus:border-gold-500 focus:outline-none"
        />
      </label>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={!ready || busy} className="mt-4 w-full sm:w-auto">
        {busy ? "Opening payment…" : `Pay ${rupees(pack.priceInr)} for ${tokensLabel(pack.tokens)}`}
      </Button>
      <p className="mt-2 text-xs text-navy-700">Secure payment by Cashfree. You pay once; nothing renews by itself.</p>
    </form>
  );
}
