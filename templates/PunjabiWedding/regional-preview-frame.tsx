"use client";

import { useState } from "react";

const RAILS = ["#festRail", "#storyRail"];

/**
 * A regional invite in the editor's preview. Each change is a whole new page, so it loads behind the one on screen and
 * takes its place where the couple were reading: nothing blinks or jumps to the top.
 */
export function RegionalPreviewFrame({ html, title }: { html: string; title: string }) {
  const [shown, setShown] = useState(html);
  function swap(next: HTMLIFrameElement) {
    const before = next.parentElement?.querySelector<HTMLIFrameElement>("iframe[data-regional='shown']")?.contentWindow, after = next.contentWindow;
    if (before && after) {
      after.scrollTo({ top: before.scrollY, behavior: "instant" });
      for (const rail of RAILS) after.document.querySelector(rail)?.scrollTo({ left: before.document.querySelector(rail)?.scrollLeft ?? 0, behavior: "instant" });
    }
    setShown(html);
  }
  return <div>
    {[shown, ...(html === shown ? [] : [html])].map((page) => (
      <iframe key={page} srcDoc={page} title={title} data-regional={page === shown ? "shown" : "next"} allow="autoplay; fullscreen; clipboard-write"
        onLoad={(event) => { if (page !== shown) swap(event.currentTarget); }}
        style={{ position: "fixed", inset: 0, zIndex: page === shown ? 2147483000 : 2147482999, width: "100%", height: "100dvh", border: 0, background: "#1b0f0c" }} />
    ))}
  </div>;
}
