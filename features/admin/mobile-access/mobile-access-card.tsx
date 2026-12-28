"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, RefreshCw, Smartphone } from "lucide-react";

import { regenerateMobileAccessCodeAction } from "@/features/admin/mobile-access/actions";
import { MOBILE_SIGN_IN_QR_PREFIX } from "@/lib/mobile-session";

interface MobileAccessCardProps {
  initialCode: string;
}

/**
 * Lets an admin see (and rotate) the code their phone needs to sign
 * into the companion mobile app as a host — see
 * services/admin-mobile-auth.ts. Shown on /admin/simple next to the
 * other Share This Event controls since it's the same "get set up on
 * your phone" moment.
 *
 * The QR is drawn in the browser, never by lib/qr.ts's third-party image
 * service: the code grants access to the event, so it must not leave here.
 */
export function MobileAccessCard({ initialCode }: MobileAccessCardProps) {
  const [code, setCode] = useState(initialCode);
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    QRCode.toDataURL(MOBILE_SIGN_IN_QR_PREFIX + code, { width: 320, margin: 2 })
      .then((url) => current && setQr(url))
      .catch(() => current && setQr(null)); // The typed code below still works.
    return () => {
      current = false;
    };
  }, [code]);

  function copy() {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function regenerate() {
    const confirmed = window.confirm(
      "Generate a new code? Anyone currently signed into the mobile app with the old code will be signed out.",
    );
    if (!confirmed) return;

    setRegenerating(true);
    setError(null);
    const result = await regenerateMobileAccessCodeAction();
    if (result.success) {
      setCode(result.code);
    } else {
      setError(result.error);
    }
    setRegenerating(false);
  }

  return (
    <div className="grid gap-2 rounded-lg border border-navy-950/10 bg-navy-950/[0.02] p-4">
      <div className="flex items-center gap-2 text-sm font-medium text-navy-950">
        <Smartphone size={15} /> Mobile App Access Code
      </div>
      <p className="text-xs text-navy-700/50">
        Open the EveryMoment app, choose &ldquo;I&rsquo;m hosting an event&rdquo;, then scan this QR code or type the
        code below. Anyone with it can manage your event, so keep it private.
      </p>
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- a data: URL drawn in the browser, nothing to optimise
        <img src={qr} alt="QR code to sign in to the EveryMoment app" width={160} height={160} className="rounded-lg bg-white" />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-lg border border-gold-500/30 bg-white px-3 py-1.5 font-mono text-sm tracking-widest text-navy-950">
          {code}
        </span>
        <button
          type="button"
          onClick={copy}
          className="tap-target flex items-center gap-1.5 rounded-full border border-navy-950/15 px-3 py-1.5 text-xs font-medium text-navy-700 transition-luxury duration-200 hover:border-navy-950/30 hover:text-navy-950"
        >
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
        </button>
        <button
          type="button"
          onClick={regenerate}
          disabled={regenerating}
          className="tap-target flex items-center gap-1.5 rounded-full border border-navy-950/15 px-3 py-1.5 text-xs font-medium text-navy-700 transition-luxury duration-200 hover:border-navy-950/30 hover:text-navy-950 disabled:opacity-50"
        >
          <RefreshCw size={13} className={regenerating ? "animate-spin" : ""} />{" "}
          {regenerating ? "Generating…" : "Generate New Code"}
        </button>
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
