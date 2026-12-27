"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** "Copy message" button under each ready-made WhatsApp message. */
export function CopyMessage({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy message: ${label}`}
      className="mt-5 inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-navy-950 px-5 text-sm font-semibold text-ivory-50 hover:bg-navy-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-950"
    >
      {state === "copied" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      <span aria-live="polite">
        {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy, select the text" : "Copy message"}
      </span>
    </button>
  );
}
