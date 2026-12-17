"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import styles from "./palace-v2.module.css";

/**
 * Fades each `[data-reveal]` inside it up into view as it scrolls on screen. Content stays visible
 * until this runs (no JavaScript, reduced motion), so nothing is ever hidden by mistake.
 */
export function PalaceReveal({ children, contents }: { children: ReactNode; /** No box of its own (display: contents), so layouts are untouched. */ contents?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let pending = [...element.querySelectorAll<HTMLElement>("[data-reveal]")];
    // By vertical position only: anything that has reached the lower part of the screen, or been scrolled
    // past (a fast fling, a sideways-scrolling row), shows; nothing can stay hidden.
    let frame = 0;
    const check = () => {
      frame = 0;
      const line = window.innerHeight * 0.92;
      pending = pending.filter((item) => {
        if (item.getBoundingClientRect().top >= line) return true;
        item.classList.add(styles.revealed!);
        return false;
      });
      if (!pending.length) stop();
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(check); };
    const stop = () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
    element.classList.add(styles.revealReady!);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => { stop(); if (frame) window.cancelAnimationFrame(frame); };
  }, []);
  return <div ref={root} style={contents ? { display: "contents" } : undefined}>{children}</div>;
}

const PETALS = Array.from({ length: 16 }, (_, i) => ({
  kind: i % 4 === 3 ? styles.leaf : styles.petal,
  left: `${(i * 61) % 100}%`,
  duration: `${11 + ((i * 7) % 9)}s`,
  delay: `-${(i * 13) % 17}s`,
  size: `${10 + ((i * 5) % 9)}px`,
  drift: `${((i * 37) % 120) - 60}px`,
}));

/** Rose petals and leaves drifting down the invitation. Decorative only; hidden for reduced motion. */
export function FallingPetals() {
  return (
    <div className={styles.petals} aria-hidden="true">
      {PETALS.map((petal, index) => (
        <span key={index} className={petal.kind} style={{
          left: petal.left, width: petal.size, height: petal.size, animationDuration: petal.duration, animationDelay: petal.delay,
          ["--drift" as string]: petal.drift,
        }} />
      ))}
    </div>
  );
}

/** The wedding hashtag, copied with one tap so guests can tag their photos. */
export function CopyHashtag({ hashtag, className }: { hashtag: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(hashtag);
    } catch {
      // Older browsers: select-and-copy fallback.
      const input = document.createElement("textarea");
      input.value = hashtag;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button type="button" className={className ?? styles.hashtagButton} onClick={copy} aria-label={`Copy ${hashtag}`}>
      <span>{hashtag}</span>
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      <span className={styles.hashtagHint} role="status">{copied ? "Copied" : "Tap to copy"}</span>
    </button>
  );
}

/** Rose (pink, red, deep maroon) and marigold petals: public/punjabi-wedding/petals. Roses come up most often. */
const PETAL_ART = ["rose-pink-1", "rose-pink-2", "rose-red-1", "rose-pink-1", "rose-deep-1", "rose-red-2",
  "rose-pink-2", "rose-deep-2", "marigold-1", "rose-red-1", "marigold-2", "rose-pink-1"];

type Petal = { id: number; left: number; size: number; art: string; fall: number; delay: number;
  sway: number; swayT: number; flip: number; axis: string; far: boolean };

const between = (min: number, max: number) => min + Math.random() * (max - min);

/**
 * Marks a section for a shower of rose petals: when it reaches the middle of the screen, a handful of
 * petals fall across the screen, swaying and turning over like real ones (again if the guest comes back
 * to it later). `loop` (the hero) also starts the shower itself and keeps a light drift going while
 * the hero is on screen. Nothing for reduced motion.
 */
export function SectionPetals({ loop }: { loop?: boolean }) {
  return (
    <>
      <span data-petal-burst={loop ? "loop" : "once"} className={styles.petalMarker} aria-hidden="true" />
      {loop && <PetalShower />}
    </>
  );
}

function PetalShower() {
  const [petals, setPetals] = useState<Petal[]>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const phone = window.innerWidth < 640;
    let nextId = 0;
    const make = (delay: number): Petal => {
      const far = Math.random() < .35;
      return {
        id: nextId++, left: between(2, 96), delay, far,
        size: far ? between(phone ? 12 : 14, phone ? 16 : 20) : between(phone ? 18 : 22, phone ? 24 : 32),
        art: PETAL_ART[Math.floor(Math.random() * PETAL_ART.length)]!,
        fall: far ? between(10, 13) : between(7, 9.5),
        sway: between(18, phone ? 32 : 46), swayT: between(2.4, 4), flip: between(3, 6),
        axis: `${between(.2, .9).toFixed(2)}, ${between(.2, .9).toFixed(2)}, 1`,
      };
    };
    const add = (list: Petal[]) => setPetals((current) => [...current, ...list].slice(-40));
    const burst = () => add(Array.from({ length: phone ? 6 : 10 }, (_, i) => make(i * .25 + Math.random() * .4)));

    let heroOnScreen = true;
    const lastBurst = new Map<Element, number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if ((entry.target as HTMLElement).dataset.petalBurst === "loop") { heroOnScreen = entry.isIntersecting; continue; }
        if (!entry.isIntersecting) continue;
        const now = Date.now();
        if (now - (lastBurst.get(entry.target) ?? 0) < 10000) continue;
        lastBurst.set(entry.target, now);
        burst();
      }
    }, { rootMargin: "-35% 0px -45% 0px" });
    document.querySelectorAll("[data-petal-burst]").forEach((marker) => observer.observe(marker));

    burst();
    const drift = window.setInterval(() => {
      if (heroOnScreen && !document.hidden) add([make(0)]);
    }, phone ? 1600 : 1000);
    return () => { observer.disconnect(); window.clearInterval(drift); };
  }, []);

  const remove = (id: number) => setPetals((current) => current.filter((petal) => petal.id !== id));

  return (
    <div className={styles.petalShower} aria-hidden="true">
      {petals.map((petal) => (
        <span key={petal.id} className={`${styles.petalFall} ${petal.far ? styles.petalFar : ""}`}
          style={{ left: `${petal.left}%`, animationDuration: `${petal.fall}s`, animationDelay: `${petal.delay}s` }}
          onAnimationEnd={(event) => { if (event.target === event.currentTarget) remove(petal.id); }}>
          <span className={styles.petalSway}
            style={{ ["--sway" as string]: `${petal.sway}px`, animationDuration: `${petal.swayT}s` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/punjabi-wedding/petals/${petal.art}.svg`} alt="" width={Math.round(petal.size)} height={Math.round(petal.size)}
              className={styles.petalFlip}
              style={{ ["--axis" as string]: petal.axis, animationDuration: `${petal.flip}s` }} />
          </span>
        </span>
      ))}
    </div>
  );
}
