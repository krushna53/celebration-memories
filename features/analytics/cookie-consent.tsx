"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { COOKIE_CONSENT_KEY, COOKIE_SETTINGS_EVENT, isNeverRecorded, parseCookieChoice, serializeCookieChoice, type CookieChoice } from "@/lib/cookie-consent";

const PROJECT_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };
type ClarityWindow = Window & { clarity?: ClarityFn };

function loadClarity(projectId: string) {
  const w = window as ClarityWindow;
  if (w.clarity) return;
  const queue: ClarityFn = (...args) => {
    (queue.q = queue.q ?? []).push(args);
  };
  w.clarity = queue;
  queue("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`;
  document.head.appendChild(script);
}

/**
 * Asks before loading Microsoft Clarity (heatmaps + session recordings).
 * Nothing is requested from Clarity until the visitor agrees; saying no
 * means it never loads. Does nothing without NEXT_PUBLIC_CLARITY_PROJECT_ID
 * (free at clarity.microsoft.com). Strictly necessary cookies (sign-in,
 * drafts) don't need this question.
 */
export function CookieConsent() {
  const pathname = usePathname();
  const [asking, setAsking] = useState(false);
  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    // Template previews sit in an iframe: the page around them asks.
    if (!PROJECT_ID || window.self !== window.top) return;
    if (isNeverRecorded(pathname)) {
      setAsking(false);
      // Clarity can't be unloaded, so a recorded visitor opening a dashboard gets a fresh page without it.
      if ((window as ClarityWindow).clarity) window.location.reload();
      return;
    }
    const saved = parseCookieChoice(readSaved(), Date.now());
    if (saved === "accepted") loadClarity(PROJECT_ID);
    setAsking(saved === null);
    const reopen = () => setAsking(true);
    window.addEventListener(COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, reopen);
  }, [pathname]);

  // The bar sits over the chat button, so floating widgets move up by its height (app/globals.css).
  useEffect(() => {
    const el = bar.current;
    if (!asking || !el) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--cookie-bar", `${el.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    root.dataset.cookieBar = "";
    return () => {
      observer.disconnect();
      delete root.dataset.cookieBar;
      root.style.removeProperty("--cookie-bar");
    };
  }, [asking]);

  function choose(choice: CookieChoice) {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, serializeCookieChoice(choice, Date.now()));
    } catch {
      /* Storage is blocked: the answer holds for this page only. */
    }
    setAsking(false);
    if (!PROJECT_ID) return;
    if (choice === "accepted") return loadClarity(PROJECT_ID);
    const clarity = (window as ClarityWindow).clarity;
    if (clarity) {
      // Changed their mind: Clarity deletes its cookies, then the reload leaves it out.
      clarity("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
      window.setTimeout(() => window.location.reload(), 300);
    }
  }

  if (!asking) return null;
  const button = "min-h-11 flex-1 rounded-full border border-navy-950 bg-white px-5 text-sm font-medium text-navy-950 hover:bg-ivory-100 sm:flex-none";
  return (
    <section ref={bar} aria-label="Cookie settings" className="fixed inset-x-0 bottom-0 z-[60] border-t border-navy-950/10 bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
        <p className="flex-1 text-sm leading-relaxed text-navy-700">
          May we use Microsoft Clarity to see how people use this site? It sets cookies and records clicks and scrolling. The site works the same if you decline.{" "}
          <Link href="/privacy#cookies" className="underline underline-offset-2">
            Read more
          </Link>
        </p>
        <div className="flex gap-3">
          <button type="button" onClick={() => choose("declined")} className={button}>
            Decline
          </button>
          <button type="button" onClick={() => choose("accepted")} className={button}>
            Accept
          </button>
        </div>
      </div>
    </section>
  );
}

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(COOKIE_CONSENT_KEY);
  } catch {
    return null;
  }
}

/** Opens the question again, so saying no is as easy as saying yes was. */
export function CookieSettingsButton({ className }: { className?: string }) {
  if (!PROJECT_ID) return null;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT))} className={className}>
      Cookie settings
    </button>
  );
}
