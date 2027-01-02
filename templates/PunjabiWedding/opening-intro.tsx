"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useAutoScroll } from "@/features/sacred-garden/components/garden/useAutoScroll";
import MusicToggle from "@/features/sacred-garden/components/MusicToggle";
import { PALACE_3D_OPENING, isWeddingCurtainFilm, isWeddingEnvelopeFilm, resolveWeddingOpeningStyle } from "@/features/client-access/wedding-fields";
import { Palace3dCard } from "./palace-3d-card";
import styles from "./opening-intro.module.css";

export function OpeningIntro({ words, ownVideo, mode, title, seal, card, musicUrl, autoPreview = false, autoOpen = false, scrollAfter = true, onDone }: { /** Played over an editor, which stays where it is: told when the opening has gone. */ onDone?: () => void; /** The couple's own words; an empty button or hint is written to suit the opening. */ words: { line: string; button: string; hint: string; skip: string }; ownVideo?: { phone: string; wide: string }; mode: Exclude<ReturnType<typeof resolveWeddingOpeningStyle>, "none">; title: string; seal: string; /** What the 3D card says; only that opening shows it. */ card?: { first: string; second: string; line?: string; date?: string }; musicUrl: string | null; autoPreview?: boolean;
  /** Opens by itself after two seconds. */ autoOpen?: boolean; /** Glides through the page once open. */ scrollAfter?: boolean }) {
  // The couple's own video plays instead of any built-in opening, full screen like the curtain films.
  const own = Boolean(ownVideo);
  const envelope = !own && (mode === "envelope" || mode === "ribbon");
  const envelopeFilm = !own && isWeddingEnvelopeFilm(mode);
  const curtainFilm = own || isWeddingCurtainFilm(mode);
  const film = envelopeFilm || curtainFilm;
  const palace3d = !own && mode === PALACE_3D_OPENING;
  const filmPath = film ? `/punjabi-wedding/openings/${mode}` : "/punjabi-wedding/opening";
  const [ownSource, setOwnSource] = useState<string>();
  useEffect(() => {
    if (ownVideo) setOwnSource(window.matchMedia("(min-aspect-ratio: 1/1)").matches ? ownVideo.wide : ownVideo.phone);
  }, [ownVideo?.phone, ownVideo?.wide]); // eslint-disable-line react-hooks/exhaustive-deps
  const poster = own ? undefined : film ? `${filmPath}.webp` : "/punjabi-wedding/opening-poster.webp";
  const coverStyle = film ? { "--opening-poster": poster ? `url("${poster}")` : "none" } as CSSProperties : undefined;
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
  const [cardShown, setCardShown] = useState(false);
  const [hands, setHands] = useState(true); // false: the invitation opens by itself
  const [revealing, setRevealing] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [booting, setBooting] = useState(true);
  const [autoScroll, setAutoScroll] = useState(false);
  useAutoScroll(autoScroll, scrollRoot, () => setAutoScroll(false));

  // The invitation always opens on the hero: a reload would otherwise put the guest back where they had scrolled to.
  const done = useRef(onDone), overEditor = Boolean(onDone);
  done.current = onDone;
  const scrollToHero = useCallback(() => {
    if (overEditor) return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    scrollRoot.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [overEditor]);

  const dismiss = useCallback(() => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    videoRef.current?.pause();
    dialogRef.current?.close();
    setIntroOpen(false);
    if (!window.location.hash) scrollToHero();
    document.getElementById("punjabi-wedding-title")?.focus({ preventScroll: true });
    done.current?.();
  }, [scrollToHero]);

  const finishOpening = useCallback(() => {
    if (!dialogRef.current?.open || revealingRef.current) return;
    revealingRef.current = true;
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    setRevealing(true);
    timeoutRef.current = window.setTimeout(() => {
      dismiss();
      if (!autoPreview && scrollAfter) setAutoScroll(true);
    }, 400);
  }, [autoPreview, dismiss, scrollAfter]);

  // The palace film ends on the 3D card, which the guest opens; every other film ends the opening itself.
  const filmDone = useCallback(() => {
    if (!palace3d) { finishOpening(); return; }
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    setCardShown(true);
  }, [finishOpening, palace3d]);

  const playMusic = useCallback(() => {
    const music = musicRef.current;
    if (!music) return;
    music.volume = 0.5;
    void music.play().catch(() => setMusicPlaying(false));
  }, []);

  function toggleMusic() {
    if (musicRef.current?.paused === false) musicRef.current.pause();
    else playMusic();
  }

  const openInvitation = useCallback((automatic = false) => {
    if (openingRef.current) return;
    openingRef.current = true;
    setStarting(true);
    setHands(!automatic);
    if (!automatic) playMusic();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dismiss();
      return;
    }
    if (!automatic) skipRef.current?.focus();
    if (envelope) {
      setPlaying(true);
      timeoutRef.current = window.setTimeout(finishOpening, 1650);
      return;
    }
    const video = videoRef.current;
    if (!video) {
      filmDone();
      return;
    }
    // the built-in films last a few seconds; the couple's own may run longer (it ends the opening itself)
    timeoutRef.current = window.setTimeout(filmDone, own ? (Number.isFinite(video.duration) ? video.duration + 5 : 60) * 1000 : palace3d ? 15000 : 9000);
    void video.play().catch((error: unknown) => {
      if (automatic && error instanceof DOMException && error.name === "NotAllowedError") {
        if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
        openingRef.current = false;
        setStarting(false);
        return;
      }
      filmDone();
    });
  }, [dismiss, envelope, filmDone, finishOpening, own, palace3d, playMusic]);

  useEffect(() => {
    const dialog = dialogRef.current;
    let frame = 0;
    let wait: number | undefined;
    scrollRoot.current = dialog?.closest("main") ?? null;
    const restoration = window.history.scrollRestoration;
    if (dialog && !window.location.hash) {
      window.history.scrollRestoration = "manual";
      scrollToHero();
      dialog.showModal();
      setIntroOpen(true);
      if (autoPreview && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => openInvitation(true));
        });
      } else if (autoOpen) {
        wait = window.setTimeout(() => { if (dialog.open) openInvitation(true); }, 2000);
      }
    }
    setBooting(false);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(wait);
      window.history.scrollRestoration = restoration;
      dialog?.close();
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, [autoOpen, autoPreview, openInvitation, scrollToHero]);

  return (
    <>
      {booting && (
        <>
          <div aria-hidden="true" className={styles.initialCover} data-curtain={mode === "curtain"} data-envelope-film={envelopeFilm} data-curtain-film={curtainFilm} style={coverStyle} />
          <noscript><style>{`.${styles.initialCover}{display:none}`}</style></noscript>
        </>
      )}
      {musicUrl && <audio ref={musicRef} loop preload="none" src={musicUrl}
        onPlay={() => setMusicPlaying(true)} onPause={() => setMusicPlaying(false)} />}
      {musicUrl && !introOpen && <MusicToggle playing={musicPlaying} onToggle={toggleMusic} className={styles.pageMusic} />}
      <dialog ref={dialogRef} className={styles.dialog} data-revealing={revealing} data-film={mode === "curtain"} data-envelope-film={envelopeFilm} data-curtain-film={curtainFilm} data-palace-3d={palace3d} style={coverStyle} aria-labelledby="punjabi-intro-title" onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}>
        {envelope ? (
          <div className={styles.envelopeStage}>
            <h2 id="punjabi-intro-title" data-edit="@names" className={styles.envelopeTitle}>{title}</h2>
            <div className={styles.envelope} data-opening={playing}>
              <div data-edit="@names" className={styles.letter} aria-hidden="true">{title}</div>
              <div className={styles.envelopePocket} aria-hidden="true" />
              <div className={styles.envelopeFlap} aria-hidden="true" />
              <button data-edit={ribbon ? undefined : "sealMonogram"} data-edit-at="below" className={ribbon ? styles.ribbon : styles.waxSeal} type="button"
                aria-label={ribbon ? "Untie the ribbon" : "Open wax-sealed invitation"}
                onClick={() => openInvitation()} disabled={playing}>
                {ribbon ? <span aria-hidden="true" /> : seal || "❋"}
              </button>
            </div>
            <p data-edit="wOpenHint" className={styles.envelopePrompt} aria-hidden="true">{words.hint || (ribbon ? "Tap the ribbon to open" : "Tap the seal to open")}</p>
          </div>
        ) : (
          <>
            <video ref={videoRef} className={styles.film} data-playing={own || playing} muted playsInline preload="auto"
              poster={poster} src={own ? ownSource : `${filmPath}.mp4`}
              aria-hidden="true" onPlaying={() => setPlaying(true)} onEnded={filmDone}
              onError={() => { if (openingRef.current) filmDone(); }} />
            <div className={styles.intro} data-envelope-film={envelopeFilm} data-curtain-film={curtainFilm} hidden={playing || cardShown}>
              {!film && words.line && <p data-edit="wOpenLine" className={styles.kicker}>{words.line}</p>}
              <h2 id="punjabi-intro-title" data-edit={film ? undefined : "@names"} className={film ? "sr-only" : undefined}>{title}</h2>
              <button data-edit="wOpenButton" className={styles.open} type="button" onClick={() => openInvitation()} disabled={starting}>
                {starting ? "Opening…" : words.button ? words.button : own ? "Open invitation" : envelopeFilm ? "Open the envelope" : palace3d ? "Enter the palace" : curtainFilm ? "Open the curtains" : "Open invitation"}
              </button>
            </div>
            {palace3d && introOpen && (starting || playing) && <Palace3dCard words={{ first: title, second: "", ...card, seal: seal || "❋" }} show={cardShown} automatic={!hands} onDone={finishOpening} />}
          </>
        )}
        {musicUrl && playing && <MusicToggle playing={musicPlaying} onToggle={toggleMusic} className={styles.introMusic} />}
        <button ref={skipRef} type="button" data-edit="wSkip" data-edit-at="left" className={styles.skip} onClick={dismiss}>{words.skip}</button>
      </dialog>
    </>
  );
}
