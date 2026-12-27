"use client";

import { useState } from "react";
import { CheckCircle2, Copy, ExternalLink } from "lucide-react";

import { Card } from "@/features/mailer/components/ui";

/** Building blocks shared by the LinkedIn / Instagram Settings pages. */

export function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-sm font-semibold text-gold-600">{n}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-navy-950">{title}</p>
          <div className="mt-2 text-sm leading-relaxed text-navy-700/80">{children}</div>
        </div>
      </div>
    </Card>
  );
}

export function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-medium text-navy-950 underline underline-offset-2">
      {children}
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}

export function CopyBox({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="my-2 flex items-center gap-2 rounded-xl border border-navy-950/10 bg-navy-950/[0.03] px-3 py-2">
      <code className="min-w-0 flex-1 truncate text-xs text-navy-950">{value || "…"}</code>
      <button
        type="button"
        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-navy-800"
        onClick={async () => {
          await navigator.clipboard.writeText(value).catch(() => undefined);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <CheckCircle2 size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
