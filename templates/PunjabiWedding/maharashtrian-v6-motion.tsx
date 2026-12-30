"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useGlide } from "./use-glide";

/**
 * Maharashtrian Tradition: the moving parts of the design (maharashtrian-v6.tsx). The antarpat
 * intro (the paithani cloth held between the couple drops while "Shubh Mangal Saavdhan" is chanted
 * and akshata is thrown), scroll reveal and the countdown.
 */

/** Scroll reveal and the countdown for everything under [data-mh-root]. */
export function MaharashtrianEffects() {
  useEffect(() => {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) e.target.classList.add("in-view");
    }), { threshold: 0.1 });
    document.querySelectorAll("[data-mh-root] .reveal").forEach((el) => io.observe(el));

    const cd = document.querySelector<HTMLElement>("[data-mh-countdown]");
    const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
    const tick = () => {
      const target = cd ? new Date(cd.dataset.mhCountdown || "").getTime() : NaN;
      if (!cd || Number.isNaN(target)) return;
      const t = Math.max(0, target - Date.now()) / 1000;
      const set = (unit: string, value: string) => { const el = cd.querySelector(`[data-unit="${unit}"]`); if (el) el.textContent = value; };
      set("d", String(Math.floor(t / 86400))); set("h", pad((t % 86400) / 3600)); set("m", pad((t % 3600) / 60)); set("s", pad(t % 60));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => { io.disconnect(); window.clearInterval(timer); };
  }, []);
  return null;
}

const GRAIN = ["#E8B22E", "#F2C94C", "#D9A21E", "#C62F3B", "#F5DC8A"];
type Grain = { id: number; style: CSSProperties };

/** Akshata (coloured rice) thrown up from both sides of the screen. */
function throwAkshata(count: number, from: number): Grain[] {
  return Array.from({ length: count }, (_, i) => {
    const fromLeft = i % 2 === 0, x0 = fromLeft ? Math.random() * 30 : 70 + Math.random() * 30;
    return { id: from + i, style: {
      left: `${x0}vw`, background: GRAIN[i % GRAIN.length],
      ["--x" as string]: `${((fromLeft ? 1 : -1) * (10 + Math.random() * 30)).toFixed(0)}vw`,
      ["--y" as string]: `-${(55 + Math.random() * 35).toFixed(0)}vh`,
      animationDuration: `${(2.2 + Math.random() * 1.4).toFixed(2)}s`, animationDelay: `${(Math.random() * 0.35).toFixed(2)}s`,
    } };
  });
}

export function MaharashtrianIntro({ words, invocation, chant, bride, groom, names }: { words: { before1: string; before2: string; hint: string; skip: string }; invocation: string; chant: string; bride: string; groom: string; names: string }) {
  const [phase, setPhase] = useState<"idle" | "opening" | "done" | "gone">("idle");
  const [opened, setOpened] = useState(false);
  useGlide(opened);
  const [chants, setChants] = useState(0);
  const [grains, setGrains] = useState<Grain[]>([]);

  useEffect(() => {
    if (phase === "gone" || phase === "done") { document.body.style.overflow = ""; return; }
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [phase]);

  function enter(fast = false) {
    if (phase !== "idle") return;
    if (fast) { setPhase("gone"); return; }
    setPhase("opening");
    const n = innerWidth < 600 ? 40 : 70;
    setChants(1);
    setGrains(throwAkshata(n, 0));
    window.setTimeout(() => { setChants(2); setGrains((g) => [...g, ...throwAkshata(n, 1000)]); }, 950);
    window.setTimeout(() => setGrains((g) => [...g, ...throwAkshata(n * 2, 2000)]), 1850);
    window.setTimeout(() => setPhase("done"), 3700);
    window.setTimeout(() => { setPhase("gone"); setOpened(true); }, 4800);
    window.setTimeout(() => setGrains([]), 7000);
  }

  return (
    <>
      {phase !== "gone" && (
        <div className={`intro${phase === "opening" || phase === "done" ? " opening" : ""}${phase === "done" ? " done" : ""}`} role="dialog" aria-label="Wedding invitation" data-edit-section="opening">
          <div className="strip" aria-hidden="true" />
          <p className="i-shri mr" data-edit="blessing">{invocation}</p>
          {/* A new key restarts the chant animation each time it is called */}
          <div key={chants} className={`mangal${chants ? " show" : ""}`} aria-hidden="true">{chant}</div>
          <div className="scene">
            <div className={`couple${Math.max(bride.length, groom.length) > 7 ? " stack" : ""}`}>
              <div className="p"><small>{words.before1}</small><b>{bride}</b></div>
              <div className="mid">&amp;</div>
              <div className="p"><small>{words.before2}</small><b>{groom}</b></div>
            </div>
            <div className="cloth">
              <div className="rod" />
              <div className="silk"><div className="motif"><p data-edit="wChant">{chant}</p></div></div>
              <div className="tassels">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>
            </div>
          </div>
          <div className="intro-txt">
            <div className="pf" data-edit="@names">{names}</div>
            <button type="button" className="tbtn" data-edit="wOpenHint" onClick={() => enter()}>{words.hint}</button>
          </div>
          <button type="button" className="skip" data-edit="wSkip" data-edit-at="left" onClick={() => enter(true)}>{words.skip}</button>
        </div>
      )}
      {grains.length > 0 && <div className="akshata" aria-hidden="true">{grains.map((g) => <i key={g.id} style={g.style} />)}</div>}
    </>
  );
}
