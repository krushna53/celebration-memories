"use client";

import { useEffect, useRef, useState } from "react";
import { palaceScript, palaceSerif } from "./palace-3d-fonts";
import type { PalaceCardScene, PalaceCardWords } from "./palace-3d-scene";
import styles from "./palace-3d.module.css";

/** Phones asked to save data, or with very little memory, get the flat card: same words, no 3D download. */
function prefersFlatCard() {
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return Boolean(device.connection?.saveData) || (device.deviceMemory ?? 8) <= 1;
}

/**
 * What follows the palace film: the couple's card, in 3D. Mounted while the film plays so it is ready in time;
 * `show` brings it in. `automatic` (previews, and invitations set to open by themselves) breaks the seal and goes on alone.
 */
export function Palace3dCard({ words, show, automatic, onDone }: { words: PalaceCardWords; show: boolean; automatic: boolean; onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const sceneRef = useRef<PalaceCardScene | null>(null);
  const pressRef = useRef<{ x: number; y: number } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "flat">("loading");
  const [open, setOpen] = useState(false);
  const { first, second, line, date, seal } = words;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let gone = false;
    const flat = () => { if (!gone) setStatus("flat"); };
    if (prefersFlatCard()) { flat(); return undefined; }
    const family = (name: string) => getComputedStyle(canvas).getPropertyValue(name).trim() || "serif";
    const lost = (event: Event) => { event.preventDefault(); flat(); };
    canvas.addEventListener("webglcontextlost", lost);
    import("./palace-3d-scene")
      .then(({ createPalaceCard }) => createPalaceCard(canvas, { first, second, line, date, seal }, { script: family("--font-p3d-script"), serif: family("--font-p3d-serif") }))
      .then((scene) => {
        if (gone) { scene.dispose(); return; }
        sceneRef.current = scene;
        setStatus("ready");
      })
      .catch(flat);
    return () => {
      gone = true;
      canvas.removeEventListener("webglcontextlost", lost);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [first, second, line, date, seal]);

  // A slow connection: the guest never waits more than a few seconds for the 3D card.
  useEffect(() => {
    if (!show || status !== "loading") return undefined;
    const wait = window.setTimeout(() => setStatus("flat"), 6000);
    return () => window.clearTimeout(wait);
  }, [show, status]);

  useEffect(() => {
    if (!show || status === "loading") return undefined;
    sceneRef.current?.enter();
    if (!automatic) { actionRef.current?.focus({ preventScroll: true }); return undefined; }
    const breakSeal = window.setTimeout(() => setOpen(true), 2200);
    return () => window.clearTimeout(breakSeal);
  }, [automatic, show, status]);

  useEffect(() => {
    if (!open) return undefined;
    sceneRef.current?.open();
    if (!automatic) return undefined;
    const goOn = window.setTimeout(onDone, 4800);
    return () => window.clearTimeout(goOn);
  }, [automatic, onDone, open]);

  const ready = show && status !== "loading";
  return (
    <div className={`${styles.stage} ${palaceScript.variable} ${palaceSerif.variable}`} data-show={show} data-open={open} hidden={!show && status === "flat"}
      onPointerDown={(event) => { pressRef.current = { x: event.clientX, y: event.clientY }; }}
      onPointerUp={(event) => {
        // a tap on the card opens it; a drag only turns it
        const from = pressRef.current;
        pressRef.current = null;
        if (ready && from && event.target === canvasRef.current && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 8) setOpen(true);
      }}>
      <canvas ref={canvasRef} className={styles.canvas} hidden={status === "flat"} aria-hidden="true" />
      {status === "flat" && (
        <div className={styles.flat}>
          {line && <p>{line}</p>}
          <strong>{first}{second && <><span>&amp;</span>{second}</>}</strong>
          {date && <p>{date}</p>}
        </div>
      )}
      {ready && (
        <div className={styles.actions}>
          {status === "ready" && !open
            ? <button key="seal" ref={actionRef} type="button" className={styles.button} onClick={() => setOpen(true)}>Break the seal</button>
            : <button key="enter" ref={actionRef} type="button" className={styles.button} onClick={onDone}>View the invitation</button>}
        </div>
      )}
    </div>
  );
}
