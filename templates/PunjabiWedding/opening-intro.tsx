"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useAutoScroll } from "@/features/sacred-garden/components/garden/useAutoScroll";
import MusicToggle from "@/features/sacred-garden/components/MusicToggle";
import { isWeddingEnvelopeFilm, resolveWeddingOpeningStyle } from "@/features/client-access/wedding-fields";
import styles from "./opening-intro.module.css";

export function OpeningIntro({ mode, title, seal, musicUrl }: { mode: Exclude<ReturnType<typeof resolveWeddingOpeningStyle>, "none">; title: string; seal: string; musicUrl: string | null }) {
  const envelope = mode === "envelope" || mode === "ribbon";
  const film = isWeddingEnvelopeFilm(mode);
  const filmPath = film ? `/punjabi-wedding/openings/${mode}` : "/punjabi-wedding/opening";
  const poster = film ? `${filmPath}.webp` : "/punjabi-wedding/opening-poster.webp";
  const coverStyle = film ? { "--envelope-poster": `url("${poster}")` } as CSSProperties : undefined;
  const ribbon = mode === "ribbon";
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const scrollRoot = useRef<HTMLElement | null>(null);
  const openingRef = useRef(false);
  const revealingRef = useRef(false);
  const timeoutRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [booting, setBooting] = useState(true);
  const [autoScroll, setAutoScroll] = useState(false);
  useAutoScroll(autoScroll, scrollRoot, () => setAutoScroll(false));

  useEffect(() => {
    const dialog = dialogRef.current;
    scrollRoot.current = dialog?.closest("main") ?? null;
    if (dialog && !window.location.hash) {
      dialog.showModal();
      setIntroOpen(true);
    }
    setBooting(false);
    return () => {
      dialog?.close();
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  function dismiss() {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    videoRef.current?.pause();
    dialogRef.current?.close();
    setIntroOpen(false);
    document.getElementById("punjabi-wedding-title")?.focus({ preventScroll: true });
  }

  function finishOpening() {
    if (!dialogRef.current?.open || revealingRef.current) return;
    revealingRef.current = true;
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    setRevealing(true);
    timeoutRef.current = window.setTimeout(() => {
      dismiss();
      setAutoScroll(true);
    }, 400);
  }

  function playMusic() {
    const music = musicRef.current;
    if (!music) return;
    music.volume = 0.5;
    void music.play().catch(() => setMusicPlaying(false));
  }

  function toggleMusic() {
    if (musicRef.current?.paused === false) musicRef.current.pause();
    else playMusic();
  }

  function openInvitation() {
    if (openingRef.current) return;
    openingRef.current = true;
    setStarting(true);
    playMusic();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dismiss();
      return;
    }
    skipRef.current?.focus();
    if (envelope) {
      setPlaying(true);
      timeoutRef.current = window.setTimeout(finishOpening, 1650);
      return;
    }
    const video = videoRef.current;
    if (!video) {
      finishOpening();
      return;
    }
    timeoutRef.current = window.setTimeout(finishOpening, 9000);
    void video.play().catch(finishOpening);
  }

  return (
    <>
      {booting && (
        <>
          <div aria-hidden="true" className={styles.initialCover} data-curtain={mode === "curtain"} data-envelope-film={film} style={coverStyle} />
          <noscript><style>{`.${styles.initialCover}{display:none}`}</style></noscript>
        </>
      )}
      {musicUrl && <audio ref={musicRef} loop preload="none" src={musicUrl}
        onPlay={() => setMusicPlaying(true)} onPause={() => setMusicPlaying(false)} />}
      {musicUrl && !introOpen && <MusicToggle playing={musicPlaying} onToggle={toggleMusic} className={styles.pageMusic} />}
      <dialog ref={dialogRef} className={styles.dialog} data-revealing={revealing} data-film={mode === "curtain"} data-envelope-film={film} style={coverStyle} aria-labelledby="punjabi-intro-title" onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}>
        {envelope ? (
          <div className={styles.envelopeStage}>
            <h2 id="punjabi-intro-title" className={styles.envelopeTitle}>{title}</h2>
            <div className={styles.envelope} data-opening={playing}>
              <div className={styles.letter} aria-hidden="true">{title}</div>
              <div className={styles.envelopePocket} aria-hidden="true" />
              <div className={styles.envelopeFlap} aria-hidden="true" />
              <button className={ribbon ? styles.ribbon : styles.waxSeal} type="button"
                aria-label={ribbon ? "Untie the ribbon" : "Open wax-sealed invitation"}
                onClick={openInvitation} disabled={playing}>
                {ribbon ? <span aria-hidden="true" /> : seal || "❋"}
              </button>
            </div>
            <p className={styles.envelopePrompt} aria-hidden="true">{ribbon ? "Tap the ribbon to open" : "Tap the seal to open"}</p>
          </div>
        ) : (
          <>
            <video ref={videoRef} className={styles.film} data-playing={playing} muted playsInline preload="auto"
              poster={poster} src={`${filmPath}.mp4`}
              aria-hidden="true" onPlaying={() => setPlaying(true)} onEnded={finishOpening}
              onError={() => { if (openingRef.current) finishOpening(); }} />
            <div className={styles.intro} data-envelope-film={film} hidden={playing}>
              {!film && <p className={styles.kicker}>Together with their families</p>}
              <h2 id="punjabi-intro-title" className={film ? "sr-only" : undefined}>{title}</h2>
              <button className={styles.open} type="button" onClick={openInvitation} disabled={starting}>
                {starting ? "Opening…" : film ? "Open the envelope" : "Open invitation"}
              </button>
            </div>
          </>
        )}
        {musicUrl && playing && <MusicToggle playing={musicPlaying} onToggle={toggleMusic} className={styles.introMusic} />}
        <button ref={skipRef} type="button" className={styles.skip} onClick={dismiss}>Skip intro</button>
      </dialog>
    </>
  );
}
