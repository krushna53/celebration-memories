"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** The host's live page address with Copy and WhatsApp share, on the screen right after they pay. */
export function SharePageLink({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-6 space-y-2 text-left">
      <label className="block text-xs uppercase tracking-[0.2em] text-ivory-100/60" htmlFor="page-link">Your page link</label>
      <div className="flex gap-2">
        <input id="page-link" readOnly value={url} onFocus={(event) => event.target.select()}
          className="min-w-0 flex-1 rounded-lg border border-gold-500/30 bg-navy-950 px-3 py-2 text-sm text-ivory-50" />
        <button type="button" aria-label="Copy page link" onClick={async () => {
          await navigator.clipboard.writeText(url).catch(() => undefined);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }} className="inline-flex items-center gap-1 rounded-lg bg-gold-500 px-3 text-sm font-medium text-navy-950">
          {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <a href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`} target="_blank" rel="noreferrer"
        className="flex w-full items-center justify-center rounded-full bg-[#25D366] px-4 py-2 text-sm font-medium text-white hover:brightness-110">
        Share on WhatsApp
      </a>
    </div>
  );
}
