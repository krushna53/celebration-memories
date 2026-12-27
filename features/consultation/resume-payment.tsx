"use client";

import Script from "next/script";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { resumeConsultationAction } from "@/features/consultation/actions";
import { CASHFREE_SDK, useCashfree } from "@/features/consultation/use-cashfree";

export function ResumePayment({ token, price }: { token: string; price: string }) {
  const [ready, setReady] = useState(false);
  const { busy, error, setError, pay } = useCashfree();
  return (
    <div>
      <Script src={CASHFREE_SDK} onReady={() => setReady(true)} onError={() => setError("The payment page couldn't load. Please refresh and try again.")} />
      <Button size="lg" disabled={busy || !ready} onClick={() => void pay(() => resumeConsultationAction(token))}>
        {busy ? "Opening payment…" : `Pay ${price}`}
      </Button>
      {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
