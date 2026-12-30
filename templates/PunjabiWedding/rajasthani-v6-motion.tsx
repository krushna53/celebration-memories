"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useGlide } from "./use-glide";

/**
 * Royal Rajasthani: the moving parts of the design (rajasthani-v6.tsx). The palace-gate intro, the
 * cusped Rajput arches and the city skyline drawn to each box's size, the toran, scroll reveal, the
 * countdown and the hashtag copy. Same behaviour as the design file, kept inside this page.
 */

/** Cusped (multifoil) Rajput arch outline for a w×h box. */
function archD(w: number, h: number, i: number, a: number, n: number, tip: number) {
  const rx = (w - 2 * i) / 2, cx = w / 2, ry = a - i - tip, p: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const t = Math.PI * (1 - k / n), s = Math.sin(t);
    p.push([cx + rx * Math.cos(t), a - ry * s - tip * Math.pow(s, 14)]);
  }
  let d = `M${i},${h - i}L${p[0]![0]},${p[0]![1]}`;
  for (let k = 1; k <= n; k++) {
    const c = Math.hypot(p[k]![0] - p[k - 1]![0], p[k]![1] - p[k - 1]![1]), r = c * 0.62;
    d += `A${r},${r} 0 0 1 ${p[k]![0].toFixed(1)},${p[k]![1].toFixed(1)}`;
  }
  return `${d}L${w - i},${h - i}Z`;
}

type ArchOptions = { a: number; n: number; fill: string; double?: boolean; clip?: string };

function drawArches(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("[data-arch]").forEach((el) => {
    const o = JSON.parse(el.dataset.arch || "{}") as ArchOptions;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w) return;
    const a = Math.min(w * o.a, h * 0.7), tip = a * 0.13;
    const svg = el.querySelector(":scope>svg.frame");
    if (!svg) return;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    let s = `<path d="${archD(w, h, 1, a, o.n, tip)}" fill="${o.fill}" stroke="url(#rr-gold)" stroke-width="1.6" pathLength="1"/>`;
    if (o.double) s += `<path d="${archD(w, h, 10, a + 4, o.n, tip * 0.9)}" fill="none" stroke="url(#rr-gold)" stroke-width=".8" pathLength="1"/>`;
    s += `<path d="M${w / 2},${-14}c-5,6 -5,10 0,14c5,-4 5,-8 0,-14z" fill="url(#rr-gold)"/><circle cx="${w / 2}" cy="${-18}" r="2.2" fill="url(#rr-gold)"/>`;
    svg.innerHTML = s;
    if (o.clip) {
      const clip = el.querySelector<HTMLElement>(o.clip);
      if (clip) clip.style.clipPath = `path("${archD(w, h, 1, a, o.n, tip)}")`;
    }
  });
  root.querySelectorAll<SVGSVGElement>("[data-sky]").forEach((svg) => {
    const W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const spec: [number, number][] = [[60, .30], [40, .50], [80, .38], [46, .62], [30, .42], [110, .46], [30, .42], [46, .62], [80, .38], [40, .50], [60, .30]];
    const sc = H / 150;
    let x = 0, d = `M0,${H}`, win = "", k = 0;
    while (x < W) {
      const [baseW, th] = spec[k++ % spec.length]!;
      const tw = baseW * sc, y = H - th * H * 0.95, dh = tw * 0.42;
      d += `L${x},${y}L${x + tw * 0.1},${y}C${x + tw * 0.1},${y - dh * 0.9} ${x + tw * 0.42},${y - dh} ${x + tw * 0.5},${y - dh * 1.3}C${x + tw * 0.58},${y - dh} ${x + tw * 0.9},${y - dh * 0.9} ${x + tw * 0.9},${y}L${x + tw},${y}`;
      for (let r = 0; r < 2; r++) {
        const wy = y + 12 + r * 24;
        if (wy + 16 < H) win += `<path d="M${x + tw / 2 - 4},${wy + 12}v-7a4,4 0 0 1 8,0v7z" fill="#E3C680" fill-opacity=".5"/>`;
      }
      x += tw;
    }
    svg.innerHTML = `<path d="${d}L${W},${H}Z" fill="#2A070E" fill-opacity=".85" stroke="url(#rr-gold)" stroke-width=".8"/>${win}`;
  });
}

/** Arches, skyline, toran, scroll reveal and the countdown for everything under [data-rr-root]. */
export function RajasthaniEffects() {
  useEffect(() => {
    const roots = Array.from(document.querySelectorAll<HTMLElement>("[data-rr-root]"));
    const draw = () => roots.forEach(drawArches);
    roots.forEach((root) => root.querySelectorAll(".toran ul").forEach((ul) => {
      if (!ul.children.length) ul.innerHTML = "<li><b></b><em></em></li>".repeat(Math.max(12, Math.round(innerWidth / 48)));
    }));
    draw();
    let resizeTimer = 0;
    const onResize = () => { window.clearTimeout(resizeTimer); resizeTimer = window.setTimeout(draw, 120); };
    addEventListener("resize", onResize);
    addEventListener("load", draw);
    void document.fonts?.ready.then(draw);

    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) e.target.classList.add("in-view");
    }), { threshold: 0.1 });
    roots.forEach((root) => root.querySelectorAll(".reveal").forEach((el) => io.observe(el)));

    const cd = document.querySelector<HTMLElement>("[data-rr-countdown]");
    const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
    const tick = () => {
      const target = cd ? new Date(cd.dataset.rrCountdown || "").getTime() : NaN;
      if (!cd || Number.isNaN(target)) return;
      const t = Math.max(0, target - Date.now()) / 1000;
      const set = (unit: string, value: string) => { const el = cd.querySelector(`[data-unit="${unit}"]`); if (el) el.textContent = value; };
      set("d", String(Math.floor(t / 86400))); set("h", pad((t % 86400) / 3600)); set("m", pad((t % 3600) / 60)); set("s", pad(t % 60));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      removeEventListener("resize", onResize);
      removeEventListener("load", draw);
      io.disconnect();
      window.clearInterval(timer);
      window.clearTimeout(resizeTimer);
    };
  }, []);
  return null;
}

const PETAL_COLOURS = ["#B8304A", "#D9475E", "#E8A33D", "#F2C14E", "#F1DA9A", "#8E1C24"];
type Petal = { id: number; style: CSSProperties };

/** The palace gate: tap the seal, the doors swing open into light, petals fall, the page appears. */
export function RajasthaniIntro({ invocation, welcome, hint, skip, names, monogram }: { invocation: string; welcome: string; hint: string; skip: string; names: string; monogram: [string, string] }) {
  const [phase, setPhase] = useState<"idle" | "opening" | "done" | "gone">("idle");
  const [opened, setOpened] = useState(false);
  useGlide(opened);
  const [petals, setPetals] = useState<Petal[]>([]);

  useEffect(() => {
    if (phase === "gone" || phase === "done") { document.body.style.overflow = ""; return; }
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [phase]);

  useEffect(() => {
    if (phase !== "idle") return;
    const ul = document.querySelector(".intro .toran ul");
    if (ul && !ul.children.length) ul.innerHTML = "<li><b></b><em></em></li>".repeat(Math.max(12, Math.round(innerWidth / 48)));
    const gate = document.querySelector(".intro");
    if (gate) drawArches(gate);
  }, [phase]);

  function enter(fast = false) {
    if (phase !== "idle") return;
    if (fast) { setPhase("gone"); return; }
    setPhase("opening");
    window.setTimeout(() => {
      const n = innerWidth < 600 ? 45 : 80;
      setPetals(Array.from({ length: n }, (_, i) => {
        const size = 8 + Math.random() * 12;
        return { id: i, style: {
          left: `${Math.random() * 100}vw`, width: `${size}px`, height: `${size * 1.2}px`, background: PETAL_COLOURS[i % PETAL_COLOURS.length],
          ["--x" as string]: `${(Math.random() * 120 - 60).toFixed(0)}px`,
          animationDuration: `${(4.5 + Math.random() * 3.5).toFixed(2)}s`, animationDelay: `${(Math.random() * 1.8).toFixed(2)}s`,
        } };
      }));
      window.setTimeout(() => setPetals([]), 9400);
    }, 1100);
    window.setTimeout(() => setPhase("done"), 2700);
    window.setTimeout(() => { setPhase("gone"); setOpened(true); }, 3700);
  }

  return (
    <>
      {phase !== "gone" && (
        <div className={`intro${phase === "opening" || phase === "done" ? " opening" : ""}${phase === "done" ? " done" : ""}`} role="dialog" aria-label="Wedding invitation" data-edit-section="opening">
          <div className="toran"><ul /></div>
          <p className="i-shri hi" data-edit="blessing">{invocation}</p>
          <div className="flash" />
          <div className="stage">
            <div className="gatewrap" data-arch='{"a":0.62,"n":10,"fill":"none","clip":".gate","double":true}'>
              <div className="gate"><div className="glow" /><div className="rays" /><div className="door l"><i /></div><div className="door r"><i /></div></div>
              <svg className="frame" style={{ zIndex: 2 }} />
              <button type="button" className="seal" onClick={() => enter()} aria-label="Open the invitation"><span>{monogram[0]}<em>&amp;</em>{monogram[1]}</span></button>
            </div>
            <div className="diya l"><b /></div><div className="diya r"><b /></div>
          </div>
          <div className="intro-txt">
            <div className="hi" data-edit="wWelcomeCall">{welcome}</div>
            <p data-edit="@names">{names}</p>
            <button type="button" className="gbtn" data-edit="wOpenHint" onClick={() => enter()}>{hint}</button>
          </div>
          <button type="button" className="skip" data-edit="wSkip" data-edit-at="left" onClick={() => enter(true)}>{skip}</button>
        </div>
      )}
      {petals.length > 0 && <div className="petals" aria-hidden="true">{petals.map((p) => <i key={p.id} style={p.style} />)}</div>}
    </>
  );
}

/** The hashtag: tap to copy it. */
export function RajasthaniTag({ hashtag, hint }: { hashtag: string; /** The small line under it. */ hint: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(hashtag); } catch { /* the text stays visible to copy by hand */ }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }
  return (
    <button type="button" className="tag" data-edit="hashtag wCopy" onClick={copy} aria-label={`Copy ${hashtag}`}>
      {hashtag}<small role="status">{copied ? "COPIED" : hint}</small>
    </button>
  );
}
