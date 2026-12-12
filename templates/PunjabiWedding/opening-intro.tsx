"use client";

import { useEffect, useRef, useState } from "react";
import { useAutoScroll } from "@/features/sacred-garden/components/garden/useAutoScroll";
import MusicToggle from "@/features/sacred-garden/components/MusicToggle";
import styles from "./opening-intro.module.css";

export function OpeningIntro() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const scrollRoot = useRef<HTMLElement | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [autoScroll, setAutoScroll] = useState(false);
  useAutoScroll(autoScroll, scrollRoot, () => setAutoScroll(false));

  useEffect(() => {
    const dialog = dialogRef.current;
    scrollRoot.current = dialog?.closest("main") ?? null;
    if (dialog && !window.location.hash) {
      dialog.showModal();
      setIntroOpen(true);
    }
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
    dismiss();
    setAutoScroll(true);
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
    playMusic();
    const video = videoRef.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dismiss();
      return;
    }
    setPlaying(true);
    skipRef.current?.focus();
    timeoutRef.current = window.setTimeout(finishOpening, 9000);
    void video.play().catch(finishOpening);
  }

  return (
    <>
      <audio ref={musicRef} loop preload="none" src="/punjabi-wedding/wedding-music.mp3"
        onPlay={() => setMusicPlaying(true)} onPause={() => setMusicPlaying(false)} />
      {!introOpen && <MusicToggle playing={musicPlaying} onToggle={toggleMusic} className={styles.pageMusic} />}
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="punjabi-intro-title" onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}>
        <video ref={videoRef} className={styles.film} muted playsInline preload="none"
          poster="/punjabi-wedding/opening-poster.webp" src="/punjabi-wedding/opening.mp4"
          aria-hidden="true" onEnded={finishOpening} onError={() => { if (playing) finishOpening(); }} />
        <div className={styles.intro} hidden={playing}>
          <p className={styles.kicker}>Together with their families</p>
          <h2 id="punjabi-intro-title">Simran &amp; Arjun</h2>
          <button className={styles.open} type="button" onClick={openInvitation}>Open invitation</button>
        </div>
        {playing && <MusicToggle playing={musicPlaying} onToggle={toggleMusic} className={styles.introMusic} />}
        <button ref={skipRef} type="button" className={styles.skip} onClick={dismiss}>Skip intro</button>
      </dialog>
    </>
  );
}
