"use client";

import { useState } from "react";

import type { CheckoutResult } from "@/features/consultation/actions";

type CashfreeWindow = Window & {
  Cashfree?: (config: { mode: string }) => {
    checkout(options: { paymentSessionId: string; redirectTarget: "_self" }): Promise<{ error?: { message?: string } }>;
  };
};

export const CASHFREE_SDK = "https://sdk.cashfree.com/js/v3/cashfree.js";

/** Opens Cashfree's own payment page in this tab; card and UPI details are only ever typed there. */
export function useCashfree() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(start: () => Promise<CheckoutResult>, onStarted?: (token: string) => void) {
    const sdk = (window as CashfreeWindow).Cashfree;
    if (!sdk) return setError("The payment page is still loading. Please try again in a moment.");
    setBusy(true);
    setError(null);
    try {
      const started = await start();
      if (!started.success) return setError(started.error);
      onStarted?.(started.data.token);
      const response = await sdk({ mode: started.data.environment }).checkout({ paymentSessionId: started.data.sessionId, redirectTarget: "_self" });
      if (response?.error) setError(response.error.message ?? "The payment wasn't completed.");
    } catch {
      setError("Couldn't open the payment page. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, setError, pay };
}
