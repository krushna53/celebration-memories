"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useGlide } from "./use-glide";

/**
 * Christian Elegance: the moving parts of the design (christian-v4.tsx). The ribbon-tied card intro
 * with confetti, deckled paper edges, eucalyptus sprigs and the monogram wreath, scroll reveal and
 * the countdown. Same behaviour as the design file, kept inside this page.
 */

function deckle(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("[data-deckle]").forEach((el) => {
    const w = el.offsetWidth, h = el.offsetHeight, j = () => (Math.random() * 2.2).toFixed(1), pts: string[] = [];
    if (!w || !h) return;
    for (let x = 0; x <= w; x += 6) pts.push(`${x}px ${j()}px`);
    for (let y = 0; y <= h; y += 6) pts.push(`calc(100% - ${j()}px) ${y}px`);
    for (let x = w; x >= 0; x -= 6) pts.push(`${x}px calc(100% - ${j()}px)`);
    for (let y = h; y >= 0; y -= 6) pts.push(`${j()}px ${y}px`);
    el.style.clipPath = `polygon(${pts.join(",")})`;
  });
}

/** Eucalyptus sprig with two small white blooms. */
function eucalyptus(root: ParentNode) {
  root.querySelectorAll<SVGSVGElement>("[data-euc]").forEach((svg) => {
    if (svg.childNodes.length) return;
    let o = '<path d="M8 100C60 80 120 60 200 20" fill="none" stroke="#7E8F74" stroke-width="1.6"/>';
    const cols = ["#A3B39A", "#8FA186", "#B7C4AF", "#7E8F74"];
    for (let k = 0; k < 11; k++) {
      const t = k / 10, x = 14 + t * 180, y = 98 - t * 76 - Math.sin(t * 3) * 6, side = k % 2 ? 1 : -1, r = 11 - t * 5;
      o += `<ellipse cx="${x + side * 4}" cy="${y - side * r}" rx="${r}" ry="${r * 0.85}" fill="${cols[k % 4]}" opacity=".92" transform="rotate(${-20 + side * 10} ${x} ${y})"/><path d="M${x} ${y}L${x + side * 4} ${y - side * r * 0.6}" stroke="#7E8F74" stroke-width=".8"/>`;
    }
    for (const [x, y] of [[60, 74], [128, 50]] as const) {
      for (let p = 0; p < 5; p++) {
        const a = (p * 72 * Math.PI) / 180, cx = x + Math.cos(a) * 5, cy = y + Math.sin(a) * 5;
        o += `<ellipse cx="${cx}" cy="${cy}" rx="5" ry="3.4" fill="#FFFDF8" stroke="#E2D6C3" stroke-width=".6" transform="rotate(${p * 72} ${cx} ${cy})"/>`;
      }
      o += `<circle cx="${x}" cy="${y}" r="2.2" fill="#D8BE86"/>`;
    }
    svg.innerHTML = o;
  });
}

function wreath(root: ParentNode) {
  root.querySelectorAll<SVGSVGElement>("[data-wreath]").forEach((svg) => {
    if (svg.childNodes.length) return;
    let o = '<circle cx="60" cy="60" r="44" fill="none" stroke="#E3CF9F" stroke-width=".8"/>';
    for (let k = 0; k < 34; k++) {
      if (k > 15 && k < 19) continue;
      const a = (k / 34) * Math.PI * 2 + Math.PI / 2, x = 60 + Math.cos(a) * 44, y = 60 + Math.sin(a) * 44, deg = (a * 180) / Math.PI + (k % 2 ? 40 : -40);
      o += `<ellipse cx="${x}" cy="${y}" rx="5" ry="2" fill="#E3CF9F" transform="rotate(${deg} ${x} ${y})"/>`;
    }
    svg.innerHTML = o;
  });
}

/** Deckled edges, sprigs, scroll reveal and the countdown for everything under [data-ce-root]. */
export function ChristianEffects() {
  useEffect(() => {
    const roots = Array.from(document.querySelectorAll<HTMLElement>("[data-ce-root]"));
    roots.forEach((root) => { eucalyptus(root); wreath(root); });
    const edges = () => roots.forEach(deckle);
    edges();
    let resizeTimer = 0;
    const onResize = () => { window.clearTimeout(resizeTimer); resizeTimer = window.setTimeout(edges, 150); };
    addEventListener("resize", onResize);
    addEventListener("load", edges);
    void document.fonts?.ready.then(edges);

    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) e.target.classList.add("in-view");
    }), { threshold: 0.15 });
    roots.forEach((root) => root.querySelectorAll(".reveal").forEach((el) => io.observe(el)));

    const cd = document.querySelector<HTMLElement>("[data-ce-countdown]");
    const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
    const tick = () => {
      const target = cd ? new Date(cd.dataset.ceCountdown || "").getTime() : NaN;
      if (!cd || Number.isNaN(target)) return;
      const t = Math.max(0, target - Date.now()) / 1000;
      const set = (unit: string, value: string) => { const el = cd.querySelector(`[data-unit="${unit}"]`); if (el) el.textContent = value; };
      set("d", String(Math.floor(t / 86400))); set("h", pad((t % 86400) / 3600)); set("m", pad((t % 3600) / 60)); set("s", pad(t % 60));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      removeEventListener("resize", onResize);
      removeEventListener("load", edges);
      io.disconnect();
      window.clearInterval(timer);
      window.clearTimeout(resizeTimer);
    };
  }, []);
  return null;
}

const CONFETTI = ["#FFFFFF", "#FBF3E6", "#EBD8CE", "#C9D3BE", "#AFC0DA", "#D8BE86"];
type Bit = { id: number; style: CSSProperties };

/** The ribbon-tied card: tap the bow, the ribbon slips off, the cover opens, confetti falls. */
export function ChristianIntro({ words, couple, names, monogram, dateMark }: { words: { invited: string; request: string; faith: string; hint: string; skip: string }; couple: string; names: string; monogram: string; dateMark: string }) {
  const [phase, setPhase] = useState<"idle" | "opening" | "done" | "gone">("idle");
  const [opened, setOpened] = useState(false);
  useGlide(opened);
  const [bits, setBits] = useState<Bit[]>([]);

  useEffect(() => {
    if (phase === "gone" || phase === "done") { document.body.style.overflow = ""; return; }
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [phase]);

  useEffect(() => {
    const intro = document.querySelector(".intro");
    if (intro) wreath(intro);
  }, []);

  function enter(fast = false) {
    if (phase !== "idle") return;
    if (fast) { setPhase("gone"); return; }
    setPhase("opening");
    window.setTimeout(() => {
      const n = innerWidth < 600 ? 60 : 110;
      setBits(Array.from({ length: n }, (_, i) => {
        const round = i % 3 === 0, size = round ? 5 + Math.random() * 4 : 6 + Math.random() * 6;
        return { id: i, style: {
          left: `${Math.random() * 100}vw`, width: `${size}px`, height: `${round ? size : size * 0.45}px`, borderRadius: round ? "50%" : "1px",
          background: CONFETTI[i % CONFETTI.length], boxShadow: "0 1px 1px rgba(0,0,0,.08)",
          ["--x" as string]: `${(Math.random() * 160 - 80).toFixed(0)}px`, ["--r" as string]: `${(Math.random() * 900 - 450).toFixed(0)}deg`,
          animationDuration: `${(3.5 + Math.random() * 3).toFixed(2)}s`, animationDelay: `${(Math.random() * 1.2).toFixed(2)}s`,
        } };
      }));
      window.setTimeout(() => setBits([]), 7500);
    }, 1500);
    window.setTimeout(() => setPhase("done"), 3100);
    window.setTimeout(() => { setPhase("gone"); setOpened(true); }, 4200);
  }

  return (
    <>
      {phase !== "gone" && (
        <div className={`intro${phase === "opening" || phase === "done" ? " opening" : ""}${phase === "done" ? " done" : ""}`} role="dialog" aria-label="Wedding invitation" data-edit-section="opening">
          <div className="stage">
            <div className="book">
              <div className="page">
                <p className="cap">{words.invited}</p>
                <div className="script">{couple}</div>
                <p>{words.request}</p>
              </div>
              <div className="cover">
                <div className="front">
                  <div className="mono"><svg viewBox="0 0 120 120" data-wreath="" aria-hidden="true" /><span data-edit="@names" data-edit-at="below">{monogram}</span></div>
                  {dateMark && <small data-edit="startAt">{dateMark}</small>}
                </div>
                <div className="back"><span className="script">{words.faith}</span></div>
              </div>
              <div className="ribbon v" /><div className="ribbon h" />
              <button type="button" className="bow" onClick={() => enter()} aria-label="Untie the ribbon">
                <svg viewBox="0 0 140 90" aria-hidden="true">
                  <defs><linearGradient id="ce-sat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".5" stopColor="#ECE6DA" /><stop offset="1" stopColor="#D7CEBD" /></linearGradient></defs>
                  <g fill="url(#ce-sat)" stroke="#CFC5B2" strokeWidth="1">
                    <path d="M66 42C50 20 18 8 10 22S30 56 66 46Z" /><path d="M74 42C90 20 122 8 130 22S110 56 74 46Z" />
                    <path d="M64 48L44 86 54 82 60 90 68 50Z" /><path d="M76 48L96 86 86 82 80 90 72 50Z" />
                    <rect x="61" y="36" width="18" height="16" rx="5" />
                  </g>
                  <g fill="none" stroke="#D9D0BF" strokeWidth="1"><path d="M60 40C46 26 26 20 18 26" /><path d="M80 40C94 26 114 20 122 26" /></g>
                </svg>
              </button>
            </div>
          </div>
          <div className="intro-txt">
            <div className="script" data-edit="@names">{names}</div>
            <span className="cap" data-edit="wOpenHint">{words.hint}</span>
          </div>
          <button type="button" className="skip" data-edit="wSkip" data-edit-at="left" onClick={() => enter(true)}>{words.skip}</button>
        </div>
      )}
      {bits.length > 0 && <div className="confetti" aria-hidden="true">{bits.map((b) => <i key={b.id} style={b.style} />)}</div>}
    </>
  );
}
