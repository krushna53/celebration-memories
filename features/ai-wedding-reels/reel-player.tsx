"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, Volume2, VolumeX } from "lucide-react";

import { drawReel, loadReelFonts, secondsOf, type ReelFrame } from "@/features/ai-wedding-reels/draw-reel";
import { activeScenes, reelMusic, SCENE_LENGTH, SCENE_STEP, type Reel, type ReelDetails } from "@/lib/ai-wedding-reels";
import { cn } from "@/lib/utils";

/** Where a scene's words have all appeared; used for stills. */
const SHOWN = 4;
/** Only one reel plays at a time on a page. */
let stopOther: (() => void) | null = null;

const fileOf = (id: string, type: "mp4" | "jpg") => `/ai-wedding-reels/${id}.${type}`;

/**
 * The reel with the couple's words, drawn live. Until it's played only the
 * still pictures are loaded. `show` jumps to a scene, so a change is seen as
 * it's typed: a clip's id, or "card" for the closing card.
 */
export function ReelPlayer({ reel, details, show, watermark = true, className }: {
  reel: Reel; details: ReelDetails; show?: { scene: string; at: number } | null; watermark?: boolean; className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const stills = useRef(new Map<string, HTMLImageElement>());
  const clock = useRef(SHOWN);
  const latest = useRef({ reel, details, watermark });
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [near, setNear] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(SHOWN);

  const scenes = activeScenes(reel, details);
  const seconds = secondsOf(reel, details);
  const sceneKey = scenes.map((s) => s.id).join();

  const draw = useCallback(() => {
    if (!canvas.current) return;
    const { reel, details, watermark } = latest.current;
    drawReel(canvas.current, {
      reel, details, watermark, t: clock.current,
      frame: (scene): ReelFrame | null => {
        const video = videos.current.get(scene.id);
        if (video && video.readyState >= 2 && !video.seeking) return { image: video, width: video.videoWidth, height: video.videoHeight };
        const still = stills.current.get(scene.id);
        return still?.complete && still.naturalWidth ? { image: still, width: still.naturalWidth, height: still.naturalHeight } : null;
      },
    });
  }, []);

  // Nothing loads until the reel is close to the screen.
  useEffect(() => {
    const target = holder.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: "400px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    for (const id of sceneKey.split(",")) {
      if (stills.current.has(id)) continue;
      const image = new Image();
      image.onload = draw;
      image.src = fileOf(id, "jpg");
      stills.current.set(id, image);
    }
    void loadReelFonts().then(draw);
  }, [near, sceneKey, draw]);

  useEffect(() => {
    latest.current = { reel, details, watermark };
    clock.current = Math.min(clock.current, seconds - 0.01);
    draw();
  }, [reel, details, watermark, seconds, draw]);

  const stop = useCallback(() => {
    setPlaying(false);
    setWaiting(false);
    audio.current?.pause();
    for (const video of videos.current.values()) video.pause();
  }, []);

  const seek = useCallback((t: number) => {
    clock.current = t;
    setTime(t);
    if (audio.current) audio.current.currentTime = t;
    activeScenes(latest.current.reel, latest.current.details).forEach((scene, i) => {
      const video = videos.current.get(scene.id);
      const local = t - i * SCENE_STEP;
      if (video && video.readyState >= 1) video.currentTime = local >= 0 && local < SCENE_LENGTH ? local : 0;
    });
    draw();
  }, [draw]);

  useEffect(() => {
    if (!show) return;
    stop();
    const list = sceneKey.split(",");
    const index = show.scene === "card" ? list.length : list.indexOf(show.scene);
    if (index >= 0) seek(index * SCENE_STEP + SHOWN);
  }, [show, sceneKey, seek, stop]);

  useEffect(() => {
    if (!playing) return;
    let handle = 0;
    let last = performance.now();
    let shownAt = 0;
    const tick = (now: number) => {
      const passed = Math.min(1, (now - last) / 1000);
      last = now;
      const list = activeScenes(latest.current.reel, latest.current.details);
      let ready = true;
      list.forEach((scene, i) => {
        const video = videos.current.get(scene.id);
        if (!video) return;
        const local = clock.current - i * SCENE_STEP;
        if (local >= 0 && local < SCENE_LENGTH) {
          if (video.readyState < 2) ready = false;
          else if (!video.seeking && Math.abs(video.currentTime - local) > 0.35) video.currentTime = local;
          if (video.paused) void video.play().catch(() => undefined);
        } else {
          if (!video.paused) video.pause();
          if (local < 0 && local > -4 && video.preload !== "auto") video.preload = "auto";
          if (video.currentTime > 0 && !video.seeking) video.currentTime = 0;
        }
      });
      const music = audio.current;
      if (ready) {
        clock.current += passed;
        if (music?.paused) void music.play().catch(() => undefined);
        if (music && Math.abs(music.currentTime - clock.current) > 0.5) music.currentTime = clock.current;
      } else music?.pause();
      setWaiting(!ready);
      if (clock.current >= secondsOf(latest.current.reel, latest.current.details)) {
        stop();
        seek(SHOWN);
        return;
      }
      draw();
      if (now - shownAt > 250) {
        shownAt = now;
        setTime(clock.current);
      }
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [playing, draw, seek, stop]);

  // Browsers stop drawing a hidden tab, so the music would carry on alone.
  useEffect(() => {
    const onHide = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [stop]);

  useEffect(() => () => { if (stopOther === stop) stopOther = null; }, [stop]);

  function toggle() {
    if (playing) return stop();
    if (stopOther && stopOther !== stop) stopOther();
    stopOther = stop;
    // From a still, start at the beginning.
    if (Math.abs(clock.current % SCENE_STEP - SHOWN) < 0.01) seek(0);
    // iPhones only allow playback that starts inside the tap itself.
    const first = videos.current.get(scenes[Math.min(scenes.length - 1, Math.floor(clock.current / SCENE_STEP))]?.id ?? "");
    void first?.play().catch(() => undefined);
    void audio.current?.play().catch(() => undefined);
    setPlaying(true);
  }

  const name = `${reel.title} wedding reel for ${details.first} and ${details.second}`;
  return (
    <div ref={holder} className={cn("group relative aspect-[9/16] w-full overflow-hidden rounded-2xl bg-navy-950/10", className)}>
      {/* The canvas is what's seen; the clips only feed it. They stay in the page because iPhones won't decode detached ones. */}
      {near ? scenes.map((scene) => (
        <video
          key={scene.id}
          ref={(node) => { if (node) videos.current.set(scene.id, node); else videos.current.delete(scene.id); }}
          src={fileOf(scene.id, "mp4")} muted playsInline preload="none" aria-hidden="true" tabIndex={-1}
          onSeeked={() => draw()} onLoadedData={() => draw()}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        />
      )) : null}
      {details.music ? <audio ref={audio} src={reelMusic(scenes.length)} preload="none" muted={muted} /> : null}
      <canvas ref={canvas} width={540} height={960} role="img" aria-label={name} className="absolute inset-0 h-full w-full" />
      <button
        type="button" onClick={toggle} aria-label={`${playing ? "Pause" : "Play"} the ${name}`}
        className="absolute inset-0 flex items-end justify-start p-3 focus-visible:outline focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-gold-500"
      >
        <span className={cn("flex h-12 w-12 items-center justify-center rounded-full bg-navy-950/70 text-ivory-50 transition-opacity", playing && !waiting && "opacity-0 group-hover:opacity-100")}>
          {waiting ? <Loader2 className="animate-spin" aria-hidden="true" /> : playing ? <Pause aria-hidden="true" /> : <Play className="ml-1" aria-hidden="true" />}
        </span>
      </button>
      {details.music && playing ? (
        <button type="button" onClick={() => setMuted(!muted)} aria-label={muted ? "Turn the music on" : "Turn the music off"} className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-navy-950/60 text-ivory-50">
          {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
        </button>
      ) : null}
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-white/30">
        <div className="h-full bg-gold-500" style={{ width: playing ? `${Math.min(100, (time / seconds) * 100)}%` : 0 }} />
      </div>
    </div>
  );
}
