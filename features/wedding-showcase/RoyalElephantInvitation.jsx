"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { PlatformChromeProvider } from "@/components/layout/platform-chrome";
import { MusicToggle, useInviteMusic } from "@/features/sacred-garden/components";
import { cssUrl, partValues } from "@/features/sacred-garden/lib/page-parts";
import { DEFAULT_MUSIC } from "@/features/sacred-garden/lib/sacred-garden";

const SCRIPT = "/invites/royal-elephant/script.js";
const SAMPLE = { first: "Kaushik", second: "Ankita", blessing: "श्री गणेशाय नमः", w: partValues("royal-elephant") };

const lettersOf = (word) =>
  "Segmenter" in Intl
    ? Array.from(new Intl.Segmenter().segment(word), (part) => part.segment)
    : [...word];

/** The names on the cover picture, written letter by letter. */
function HeroNames({ first, second }) {
  const a = lettersOf(first), b = lettersOf(second);
  const write = (letters, from) =>
    letters.map((letter, i) => (
      <span key={i} className="re-ch" style={{ "--d": `${((from + i) * 0.09 + 0.3).toFixed(2)}s` }}>
        {letter === " " ? "\u00a0" : letter}
      </span>
    ));
  return (
    <h1 className="re-heroNames" aria-label={`${first} & ${second}`} style={{ "--letters": a.length + b.length + 2 }}>
      <span aria-hidden="true">{write(a, 0)}</span>
      <span className="re-amp" aria-hidden="true">{write(["&"], a.length)}</span>
      <span aria-hidden="true">{write(b, a.length + 1)}</span>
    </h1>
  );
}

/**
 * Royal Elephant invitation, converted to a React-rendered page while preserving its existing markup and styles.
 * As a sample: designsHref is where "All designs" goes and createHref the page "Create your own" opens.
 * As a couple's website: `content` (royalElephantContent) replaces every sample detail before the card can be opened,
 * `w` in it holds the design's own words and pictures, or the couple's (lib/page-parts.js), `rsvp` is the site's live RSVP, and cover={false} starts on the page itself (the maker's preview, or back from a sign-in on the RSVP).
 */
export default function RoyalElephantInvitation({ designsHref, createHref, content = null, rsvp = null, cover = true }) {
  const page = useRef(null);
  const [musicSrc, setMusicSrc] = useState(content ? content.music : DEFAULT_MUSIC);
  const [opened, setOpened] = useState(false);
  const [embeddedThumb, setEmbeddedThumb] = useState(false);
  const [scripted, setScripted] = useState(false);
  const music = useInviteMusic({ src: musicSrc || undefined });
  const { first, second, blessing, w } = content ?? SAMPLE;
  const names = `${first} & ${second}`;

  // The page's behaviour (script.js) runs once for every visit to the page, not once per site, so it is not a next/script.
  useEffect(() => {
    let element, retry;
    const load = (attempt) => {
      element = Object.assign(document.createElement("script"), { src: attempt ? `${SCRIPT}?${attempt}` : SCRIPT });
      element.onload = () => setScripted(true);
      // a couple's card stays closed until their details are in, so keep trying on a weak connection
      element.onerror = () => { retry = window.setTimeout(load, 1500, attempt + 1); };
      document.body.append(element);
    };
    load(0);
    return () => {
      window.clearTimeout(retry);
      element.onload = element.onerror = null;
      element.remove();
    };
  }, []);

  // the couple's details, again whenever they change (the maker's live preview)
  const details = content && JSON.stringify(content);
  useEffect(() => {
    if (!scripted || !details) return;
    page.current.dispatchEvent(new CustomEvent("re-content", { detail: JSON.parse(details) }));
  }, [scripted, details]);

  // straight to the page, without the folded card
  useEffect(() => {
    if (!scripted || cover) return undefined;
    const root = document.documentElement, opener = document.getElementById("open-invite");
    root.classList.add("re-skip-opening");
    opener.checked = true;
    opener.dispatchEvent(new Event("change", { bubbles: true }));
    setOpened(true);
    return () => root.classList.remove("re-skip-opening");
  }, [scripted, cover]);

  useEffect(() => {
    // The invitation always starts from its cover: on a refresh, and also when opened from the gallery, where the
    // app's in-page navigation would otherwise keep the gallery's scroll offset (landing on Celebrations).
    if (cover) {
      if ("scrollRestoration" in window.history)
        window.history.scrollRestoration = "manual";
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
    if (details) return undefined;

    const params = new URLSearchParams(window.location.search);
    setEmbeddedThumb(params.has("thumb"));
    if (params.has("preview")) setOpened(true);
    const receiveContent = (event) => {
      if (
        event.origin !== window.location.origin ||
        event.data?.source !== "royal-elephant-app" ||
        event.data?.type !== "content"
      )
        return;
      setMusicSrc(event.data.data?.music || "");
    };
    window.addEventListener("message", receiveContent);
    return () => window.removeEventListener("message", receiveContent);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);

  return (
    <PlatformChromeProvider hidden>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link
        rel="preconnect"
        href="https://fonts.gstatic.com"
        crossOrigin="anonymous"
      />
      <link
        href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,700;1,400;1,700&family=Tiro+Devanagari+Hindi&family=Poppins:wght@600&display=swap"
        rel="stylesheet"
      />
      <link
        rel="stylesheet"
        href="/invites/royal-elephant/style.css"
        precedence="default"
      />
      <div className="royal-elephant-react" style={{ "--re-date-border": cssUrl(w.reDateBorder), "--re-flourish": cssUrl(w.reFlourish) }}>
        {"\r\n    "}

        {"\r\n    "}
        <input
          type="checkbox"
          id="open-invite"
          className="open-toggle"
          aria-label={`Open the wedding invitation of ${names}`}
          disabled={Boolean(content)} // until script.js has filled in the couple's details
              onChange={(event) => {
                if (!event.currentTarget.checked || embeddedThumb) return;
                setOpened(true);
                music.play();
              }}
        />
        {"\r\n    "}
        {!content && (
          <>
            <a className="site-back" href={designsHref}>
              {"← All designs"}
            </a>
            {"\r\n    "}
            <form
              className="site-create"
              method="get"
              action={createHref}
            >
              {"\r\n      "}
              <input type="hidden" name="design" value="royal-elephant" />
              <button type="submit">{"Create your own"}</button>
              {"\r\n    "}
            </form>
          </>
        )}
        {"\r\n    "}
        <label
          htmlFor="open-invite"
          className="rf-stage"
          style={{
            "--main": "#6a1030",
            "--dark": "#3e0718",
            "--trim": "#caa052",
          }}
        >
          {"\r\n      "}
          <div className="rf-side rf-sideL">
            <i></i>
          </div>
          {"\r\n      "}
          <div className="rf-side rf-sideR">
            <i></i>
          </div>
          {"\r\n      "}
          <div className="rf-flap rf-top">
            {"\r\n        "}
            <div className="rf-strip rf-stripL"></div>
            {"\r\n        "}
            <div className="rf-panel">
              {"\r\n          "}
              <img
                className="rf-sprig"
                src={w.reSprig}
                alt=""
                draggable="false"
              />
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <div className="rf-mid"></div>
            {"\r\n        "}
            <div className="rf-panel rf-panelR">
              {"\r\n          "}
              <img
                className="rf-sprig"
                src={w.reSprig}
                alt=""
                draggable="false"
              />
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <div className="rf-strip rf-stripR"></div>
            {"\r\n      "}
          </div>
          {"\r\n      "}
          <div className="rf-flap rf-bottom">
            {"\r\n        "}
            <div className="rf-strip rf-stripL"></div>
            {"\r\n        "}
            <div className="rf-panel">
              {"\r\n          "}
              <img
                className="rf-elephant"
                src={w.reElephant}
                alt=""
                draggable="false"
              />
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <div className="rf-mid"></div>
            {"\r\n        "}
            <div className="rf-panel rf-panelR">
              {"\r\n          "}
              <img
                className="rf-elephant"
                src={w.reElephant}
                alt=""
                draggable="false"
              />
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <div className="rf-strip rf-stripR"></div>
            {"\r\n      "}
          </div>
          {"\r\n      "}
          <div className="rf-slot">
            {"\r\n        "}
            <div className="rf-card">
              {"\r\n          "}
              <img
                className="rf-ganesha"
                src={w.reGanesha}
                alt=""
                draggable="false"
              />
              {"\r\n          "}
              <p className="rf-blessing" hidden={!blessing}>{blessing}</p>
              {"\r\n          "}
              <p className="rf-lead">{w.reLead}</p>
              {"\r\n          "}
              <span className="rf-tap" aria-hidden="true">
                <span>{w.reTap}</span>
              </span>
              {"\r\n        "}
            </div>
            {"\r\n      "}
          </div>
          {"\r\n    "}
        </label>
        {"\r\n    "}
        <main ref={page} className="pt-page re-page">
          {"\r\n      "}
          <header className="re-hero">
            {"\n        "}
            <img
              className="re-heroPhoto"
              src={w.reHeroPhoto}
              alt=""
              fetchPriority="high"
            />
            {"\n        "}
            <HeroNames first={first} second={second} />
            {"\r\n        "}
            <p className="re-heroBlessing" hidden={!blessing}>{blessing}</p>
            {"\r\n        "}
            <a
              className="re-scrollHint"
              href="#families"
              aria-label="Scroll down to the invitation"
            >
              <span>{w.reScroll}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {"\r\n            "}
                <path d="M6 9l6 6 6-6"></path>
                {"\r\n            "}
                <path d="M6 4l6 6 6-6"></path>
              </svg>
            </a>
            {"\r\n      "}
          </header>
          {"\r\n      "}
          <section className="re-paperSec" id="families">
            {"\r\n        "}
            <p className="re-request">
              {w.reRequest.split("\n").map((line, i) => (
                <Fragment key={i}>{i > 0 && <br />}{line}</Fragment>
              ))}
            </p>
            {"\r\n        "}
            <div className="re-scrollWrap">
              {"\r\n          "}
              <svg
                className="re-pendant"
                viewBox="0 0 120 320"
                aria-hidden="true"
              >
                {"\r\n            "}
                <path d="M60 6 V300" stroke="#d9a646" strokeWidth="2"></path>
                {"\r\n            "}
                <circle cx="60" cy="8" r="5" fill="#d9a646"></circle>
                {"\r\n            "}
                <path
                  d="M60 52 C 50 44, 50 30, 60 20 C 70 30, 70 44, 60 52Z"
                  fill="#e88aa0"
                  stroke="#b9556d"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 70) scale(1 1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 70) scale(-1 1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 112) scale(1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 112) scale(-1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <g transform="translate(26 96) scale(0.9)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g transform="translate(94 96) scale(0.9)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <circle
                  cx="60"
                  cy="168"
                  r="40"
                  fill="none"
                  stroke="#d9a646"
                  strokeWidth="2.5"
                ></circle>
                {"\r\n            "}
                <circle
                  cx="60"
                  cy="168"
                  r="34"
                  fill="none"
                  stroke="#d9a646"
                  strokeWidth="1"
                  strokeDasharray="2 4"
                ></circle>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(0 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(45 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(90 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(135 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(180 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(225 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(270 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(315 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(22 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(67 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(112 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(157 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(202 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(247 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(292 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(337 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <circle cx="60" cy="168" r="10" fill="#fbdde3"></circle>
                {"\r\n            "}
                <circle cx="60" cy="168" r="5" fill="#e6b44c"></circle>
                {"\r\n            "}
                <path
                  transform="translate(60 222) scale(1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 222) scale(-1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 258) scale(0.9 0.9) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 258) scale(-0.9 0.9) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <g transform="translate(30 236) scale(0.75)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g transform="translate(90 236) scale(0.75)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <path
                  d="M60 282 C 52 292, 54 306, 60 316 C 66 306, 68 292, 60 282Z"
                  fill="#d9a646"
                ></path>
                {"\r\n          "}
              </svg>
              {"\r\n          "}
              <div className="re-scroll">
                {"\r\n            "}
                <span className="re-rod" aria-hidden="true">
                  <i className="re-cap"></i>
                  <i className="re-bar"></i>
                  <i className="re-cap re-capR"></i>
                </span>
                {"\r\n            "}
                <div className="re-roll">
                  {"\r\n              "}
                  <div className="re-sheet">
                    {"\r\n                "}
                    <div className="re-sheetIn">
                      {"\r\n                  "}
                      <h2 className="re-person">{"Chi. Kaushik Verma"}</h2>
                      {"\r\n                  "}
                      <p className="re-rel">{"Son of"}</p>
                      {"\r\n                  "}
                      <p className="re-parent">{"Shri Rajesh Kumar Verma"}</p>
                      {"\r\n                  "}
                      <p className="re-parent">
                        <span className="re-and">{"&"}</span>
                        {"Smt. Kavita Verma"}
                      </p>
                      {"\r\n                  "}
                      <p className="re-rel">{"Grandson of"}</p>
                      {"\r\n                  "}
                      <p className="re-parent">
                        {"Late Shri Hari Prasad Verma"}
                      </p>
                      {"\r\n                  "}
                      <p className="re-parent">
                        <span className="re-and">{"&"}</span>
                        {"Late Smt. Shanti Devi Verma"}
                      </p>
                      {"\r\n                  "}
                      <svg
                        className="re-sheetLotus"
                        viewBox="0 0 200 110"
                        aria-hidden="true"
                      >
                        {"\r\n                    "}
                        <g fill="#4f7f46">
                          {"\r\n                      "}
                          <path d="M100 96 C 70 96, 34 86, 8 64 C 40 70, 72 80, 100 96Z"></path>
                          {"\r\n                      "}
                          <path d="M100 96 C 130 96, 166 86, 192 64 C 160 70, 128 80, 100 96Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#3a623b">
                          {"\r\n                      "}
                          <path d="M100 98 C 76 104, 52 104, 30 96 C 52 94, 78 94, 100 98Z"></path>
                          {"\r\n                      "}
                          <path d="M100 98 C 124 104, 148 104, 170 96 C 148 94, 122 94, 100 98Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#8f1532">
                          {"\r\n                      "}
                          <path d="M100 92 C 78 84, 62 66, 58 40 C 78 52, 94 70, 100 92Z"></path>
                          {"\r\n                      "}
                          <path d="M100 92 C 122 84, 138 66, 142 40 C 122 52, 106 70, 100 92Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#b3203f">
                          {"\r\n                      "}
                          <path d="M100 92 C 84 76, 78 52, 84 26 C 96 44, 102 68, 100 92Z"></path>
                          {"\r\n                      "}
                          <path d="M100 92 C 116 76, 122 52, 116 26 C 104 44, 98 68, 100 92Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <path
                          d="M100 92 C 90 70, 90 36, 100 8 C 110 36, 110 70, 100 92Z"
                          fill="#d8344f"
                        ></path>
                        {"\r\n                    "}
                        <path
                          d="M100 86 C 95 66, 95 40, 100 20"
                          stroke="#f6b8c4"
                          strokeWidth="1.4"
                          fill="none"
                          opacity=".7"
                        ></path>
                        {"\r\n                    "}
                        <g fill="#e6b44c">
                          {"\r\n                      "}
                          <circle cx="70" cy="30" r="3"></circle>
                          {"\r\n                      "}
                          <circle cx="130" cy="30" r="3"></circle>
                          {"\r\n                      "}
                          <circle cx="100" cy="2" r="2.4"></circle>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                  "}
                      </svg>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </div>
                {"\r\n            "}
                <span className="re-rod" aria-hidden="true">
                  <i className="re-cap"></i>
                  <i className="re-bar"></i>
                  <i className="re-cap re-capR"></i>
                </span>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <div className="re-joiner" aria-hidden="true">
              {"\r\n          "}
              <i></i>
              <svg
                className="re-joinerLotus"
                viewBox="0 0 200 110"
                aria-hidden="true"
              >
                {"\r\n            "}
                <g fill="#4f7f46">
                  {"\r\n              "}
                  <path d="M100 96 C 70 96, 34 86, 8 64 C 40 70, 72 80, 100 96Z"></path>
                  {"\r\n              "}
                  <path d="M100 96 C 130 96, 166 86, 192 64 C 160 70, 128 80, 100 96Z"></path>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g fill="#3a623b">
                  {"\r\n              "}
                  <path d="M100 98 C 76 104, 52 104, 30 96 C 52 94, 78 94, 100 98Z"></path>
                  {"\r\n              "}
                  <path d="M100 98 C 124 104, 148 104, 170 96 C 148 94, 122 94, 100 98Z"></path>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g fill="#8f1532">
                  {"\r\n              "}
                  <path d="M100 92 C 78 84, 62 66, 58 40 C 78 52, 94 70, 100 92Z"></path>
                  {"\r\n              "}
                  <path d="M100 92 C 122 84, 138 66, 142 40 C 122 52, 106 70, 100 92Z"></path>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g fill="#b3203f">
                  {"\r\n              "}
                  <path d="M100 92 C 84 76, 78 52, 84 26 C 96 44, 102 68, 100 92Z"></path>
                  {"\r\n              "}
                  <path d="M100 92 C 116 76, 122 52, 116 26 C 104 44, 98 68, 100 92Z"></path>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <path
                  d="M100 92 C 90 70, 90 36, 100 8 C 110 36, 110 70, 100 92Z"
                  fill="#d8344f"
                ></path>
                {"\r\n            "}
                <path
                  d="M100 86 C 95 66, 95 40, 100 20"
                  stroke="#f6b8c4"
                  strokeWidth="1.4"
                  fill="none"
                  opacity=".7"
                ></path>
                {"\r\n            "}
                <g fill="#e6b44c">
                  {"\r\n              "}
                  <circle cx="70" cy="30" r="3"></circle>
                  {"\r\n              "}
                  <circle cx="130" cy="30" r="3"></circle>
                  {"\r\n              "}
                  <circle cx="100" cy="2" r="2.4"></circle>
                  {"\r\n            "}
                </g>
              </svg>
              <i></i>
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <p className="re-withText">{w.reWith}</p>
            {"\r\n        "}
            <div className="re-scrollWrap">
              {"\r\n          "}
              <svg
                className="re-pendant"
                viewBox="0 0 120 320"
                aria-hidden="true"
              >
                {"\r\n            "}
                <path d="M60 6 V300" stroke="#d9a646" strokeWidth="2"></path>
                {"\r\n            "}
                <circle cx="60" cy="8" r="5" fill="#d9a646"></circle>
                {"\r\n            "}
                <path
                  d="M60 52 C 50 44, 50 30, 60 20 C 70 30, 70 44, 60 52Z"
                  fill="#e88aa0"
                  stroke="#b9556d"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 70) scale(1 1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 70) scale(-1 1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 112) scale(1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 112) scale(-1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <g transform="translate(26 96) scale(0.9)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g transform="translate(94 96) scale(0.9)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <circle
                  cx="60"
                  cy="168"
                  r="40"
                  fill="none"
                  stroke="#d9a646"
                  strokeWidth="2.5"
                ></circle>
                {"\r\n            "}
                <circle
                  cx="60"
                  cy="168"
                  r="34"
                  fill="none"
                  stroke="#d9a646"
                  strokeWidth="1"
                  strokeDasharray="2 4"
                ></circle>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(0 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(45 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(90 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(135 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(180 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(225 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(270 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(315 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(22 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(67 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(112 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(157 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(202 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(247 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(292 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(337 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <circle cx="60" cy="168" r="10" fill="#fbdde3"></circle>
                {"\r\n            "}
                <circle cx="60" cy="168" r="5" fill="#e6b44c"></circle>
                {"\r\n            "}
                <path
                  transform="translate(60 222) scale(1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 222) scale(-1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 258) scale(0.9 0.9) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 258) scale(-0.9 0.9) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <g transform="translate(30 236) scale(0.75)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g transform="translate(90 236) scale(0.75)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <path
                  d="M60 282 C 52 292, 54 306, 60 316 C 66 306, 68 292, 60 282Z"
                  fill="#d9a646"
                ></path>
                {"\r\n          "}
              </svg>
              {"\r\n          "}
              <div className="re-scroll">
                {"\r\n            "}
                <span className="re-rod" aria-hidden="true">
                  <i className="re-cap"></i>
                  <i className="re-bar"></i>
                  <i className="re-cap re-capR"></i>
                </span>
                {"\r\n            "}
                <div className="re-roll">
                  {"\r\n              "}
                  <div className="re-sheet">
                    {"\r\n                "}
                    <div className="re-sheetIn">
                      {"\r\n                  "}
                      <h2 className="re-person">{"Kum. Ankita Sharma"}</h2>
                      {"\r\n                  "}
                      <p className="re-rel">{"Daughter of"}</p>
                      {"\r\n                  "}
                      <p className="re-parent">
                        {"Shri Ramesh Chandra Sharma"}
                      </p>
                      {"\r\n                  "}
                      <p className="re-parent">
                        <span className="re-and">{"&"}</span>
                        {"Smt. Sunita Sharma"}
                      </p>
                      {"\r\n                  "}
                      <p className="re-rel">{"Granddaughter of"}</p>
                      {"\r\n                  "}
                      <p className="re-parent">
                        {"Late Shri Pandit Brij Mohan Sharma"}
                      </p>
                      {"\r\n                  "}
                      <p className="re-parent">
                        <span className="re-and">{"&"}</span>
                        {"Late Smt. Kamla Devi Sharma"}
                      </p>
                      {"\r\n                  "}
                      <svg
                        className="re-sheetLotus"
                        viewBox="0 0 200 110"
                        aria-hidden="true"
                      >
                        {"\r\n                    "}
                        <g fill="#4f7f46">
                          {"\r\n                      "}
                          <path d="M100 96 C 70 96, 34 86, 8 64 C 40 70, 72 80, 100 96Z"></path>
                          {"\r\n                      "}
                          <path d="M100 96 C 130 96, 166 86, 192 64 C 160 70, 128 80, 100 96Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#3a623b">
                          {"\r\n                      "}
                          <path d="M100 98 C 76 104, 52 104, 30 96 C 52 94, 78 94, 100 98Z"></path>
                          {"\r\n                      "}
                          <path d="M100 98 C 124 104, 148 104, 170 96 C 148 94, 122 94, 100 98Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#8f1532">
                          {"\r\n                      "}
                          <path d="M100 92 C 78 84, 62 66, 58 40 C 78 52, 94 70, 100 92Z"></path>
                          {"\r\n                      "}
                          <path d="M100 92 C 122 84, 138 66, 142 40 C 122 52, 106 70, 100 92Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#b3203f">
                          {"\r\n                      "}
                          <path d="M100 92 C 84 76, 78 52, 84 26 C 96 44, 102 68, 100 92Z"></path>
                          {"\r\n                      "}
                          <path d="M100 92 C 116 76, 122 52, 116 26 C 104 44, 98 68, 100 92Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <path
                          d="M100 92 C 90 70, 90 36, 100 8 C 110 36, 110 70, 100 92Z"
                          fill="#d8344f"
                        ></path>
                        {"\r\n                    "}
                        <path
                          d="M100 86 C 95 66, 95 40, 100 20"
                          stroke="#f6b8c4"
                          strokeWidth="1.4"
                          fill="none"
                          opacity=".7"
                        ></path>
                        {"\r\n                    "}
                        <g fill="#e6b44c">
                          {"\r\n                      "}
                          <circle cx="70" cy="30" r="3"></circle>
                          {"\r\n                      "}
                          <circle cx="130" cy="30" r="3"></circle>
                          {"\r\n                      "}
                          <circle cx="100" cy="2" r="2.4"></circle>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                  "}
                      </svg>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </div>
                {"\r\n            "}
                <span className="re-rod" aria-hidden="true">
                  <i className="re-cap"></i>
                  <i className="re-bar"></i>
                  <i className="re-cap re-capR"></i>
                </span>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n      "}
          </section>
          {"\r\n      "}
          <section className="re-dateSec">
            {"\r\n        "}
            {"\r\n        "}
            <input
              type="checkbox"
              id="reveal-date"
              className="reveal-toggle"
              aria-label="Reveal the date"
            />
            {"\r\n        "}
            <img
              className="re-dateRoses"
              src={w.reRoses}
              alt=""
            />
            {"\r\n        "}
            <div className="re-dateRow">
              {"\r\n          "}
              <div className="re-confetti" aria-hidden="true">
                {"\r\n            "}
                <i
                  style={{
                    left: "8%",
                    width: "4px",
                    height: "4px",
                    "--fall": "60px",
                    "--drift": "-40px",
                    animationDelay: "1.90s",
                  }}
                ></i>
                <i
                  style={{
                    left: "45%",
                    width: "6px",
                    height: "6px",
                    "--fall": "113px",
                    "--drift": "-11px",
                    animationDelay: "1.96s",
                  }}
                ></i>
                <i
                  style={{
                    left: "82%",
                    width: "8px",
                    height: "8px",
                    "--fall": "166px",
                    "--drift": "18px",
                    animationDelay: "2.02s",
                  }}
                ></i>
                <i
                  style={{
                    left: "35%",
                    width: "10px",
                    height: "10px",
                    "--fall": "79px",
                    "--drift": "-33px",
                    animationDelay: "2.08s",
                  }}
                ></i>
                <i
                  style={{
                    left: "72%",
                    width: "4px",
                    height: "4px",
                    "--fall": "132px",
                    "--drift": "-4px",
                    animationDelay: "2.14s",
                  }}
                ></i>
                <i
                  style={{
                    left: "25%",
                    width: "6px",
                    height: "6px",
                    "--fall": "185px",
                    "--drift": "25px",
                    animationDelay: "2.20s",
                  }}
                ></i>
                <i
                  style={{
                    left: "62%",
                    width: "8px",
                    height: "8px",
                    "--fall": "98px",
                    "--drift": "-26px",
                    animationDelay: "2.26s",
                  }}
                ></i>
                <i
                  style={{
                    left: "15%",
                    width: "10px",
                    height: "10px",
                    "--fall": "151px",
                    "--drift": "3px",
                    animationDelay: "2.32s",
                  }}
                ></i>
                <i
                  style={{
                    left: "52%",
                    width: "4px",
                    height: "4px",
                    "--fall": "64px",
                    "--drift": "32px",
                    animationDelay: "2.38s",
                  }}
                ></i>
                <i
                  style={{
                    left: "89%",
                    width: "6px",
                    height: "6px",
                    "--fall": "117px",
                    "--drift": "-19px",
                    animationDelay: "1.90s",
                  }}
                ></i>
                <i
                  style={{
                    left: "42%",
                    width: "8px",
                    height: "8px",
                    "--fall": "170px",
                    "--drift": "10px",
                    animationDelay: "1.96s",
                  }}
                ></i>
                <i
                  style={{
                    left: "79%",
                    width: "10px",
                    height: "10px",
                    "--fall": "83px",
                    "--drift": "39px",
                    animationDelay: "2.02s",
                  }}
                ></i>
                <i
                  style={{
                    left: "32%",
                    width: "4px",
                    height: "4px",
                    "--fall": "136px",
                    "--drift": "-12px",
                    animationDelay: "2.08s",
                  }}
                ></i>
                <i
                  style={{
                    left: "69%",
                    width: "6px",
                    height: "6px",
                    "--fall": "189px",
                    "--drift": "17px",
                    animationDelay: "2.14s",
                  }}
                ></i>
                <i
                  style={{
                    left: "22%",
                    width: "8px",
                    height: "8px",
                    "--fall": "102px",
                    "--drift": "-34px",
                    animationDelay: "2.20s",
                  }}
                ></i>
                <i
                  style={{
                    left: "59%",
                    width: "10px",
                    height: "10px",
                    "--fall": "155px",
                    "--drift": "-5px",
                    animationDelay: "2.26s",
                  }}
                ></i>
                <i
                  style={{
                    left: "12%",
                    width: "4px",
                    height: "4px",
                    "--fall": "68px",
                    "--drift": "24px",
                    animationDelay: "2.32s",
                  }}
                ></i>
                <i
                  style={{
                    left: "49%",
                    width: "6px",
                    height: "6px",
                    "--fall": "121px",
                    "--drift": "-27px",
                    animationDelay: "2.38s",
                  }}
                ></i>
                <i
                  style={{
                    left: "86%",
                    width: "8px",
                    height: "8px",
                    "--fall": "174px",
                    "--drift": "2px",
                    animationDelay: "1.90s",
                  }}
                ></i>
                <i
                  style={{
                    left: "39%",
                    width: "10px",
                    height: "10px",
                    "--fall": "87px",
                    "--drift": "31px",
                    animationDelay: "1.96s",
                  }}
                ></i>
                <i
                  style={{
                    left: "76%",
                    width: "4px",
                    height: "4px",
                    "--fall": "140px",
                    "--drift": "-20px",
                    animationDelay: "2.02s",
                  }}
                ></i>
                <i
                  style={{
                    left: "29%",
                    width: "6px",
                    height: "6px",
                    "--fall": "193px",
                    "--drift": "9px",
                    animationDelay: "2.08s",
                  }}
                ></i>
                <i
                  style={{
                    left: "66%",
                    width: "8px",
                    height: "8px",
                    "--fall": "106px",
                    "--drift": "38px",
                    animationDelay: "2.14s",
                  }}
                ></i>
                <i
                  style={{
                    left: "19%",
                    width: "10px",
                    height: "10px",
                    "--fall": "159px",
                    "--drift": "-13px",
                    animationDelay: "2.20s",
                  }}
                ></i>
                <i
                  style={{
                    left: "56%",
                    width: "4px",
                    height: "4px",
                    "--fall": "72px",
                    "--drift": "16px",
                    animationDelay: "2.26s",
                  }}
                ></i>
                <i
                  style={{
                    left: "9%",
                    width: "6px",
                    height: "6px",
                    "--fall": "125px",
                    "--drift": "-35px",
                    animationDelay: "2.32s",
                  }}
                ></i>
                <i
                  style={{
                    left: "46%",
                    width: "8px",
                    height: "8px",
                    "--fall": "178px",
                    "--drift": "-6px",
                    animationDelay: "2.38s",
                  }}
                ></i>
                <i
                  style={{
                    left: "83%",
                    width: "10px",
                    height: "10px",
                    "--fall": "91px",
                    "--drift": "23px",
                    animationDelay: "1.90s",
                  }}
                ></i>
                <i
                  style={{
                    left: "36%",
                    width: "4px",
                    height: "4px",
                    "--fall": "144px",
                    "--drift": "-28px",
                    animationDelay: "1.96s",
                  }}
                ></i>
                <i
                  style={{
                    left: "73%",
                    width: "6px",
                    height: "6px",
                    "--fall": "197px",
                    "--drift": "1px",
                    animationDelay: "2.02s",
                  }}
                ></i>
                <i
                  style={{
                    left: "26%",
                    width: "8px",
                    height: "8px",
                    "--fall": "110px",
                    "--drift": "30px",
                    animationDelay: "2.08s",
                  }}
                ></i>
                <i
                  style={{
                    left: "63%",
                    width: "10px",
                    height: "10px",
                    "--fall": "163px",
                    "--drift": "-21px",
                    animationDelay: "2.14s",
                  }}
                ></i>
                <i
                  style={{
                    left: "16%",
                    width: "4px",
                    height: "4px",
                    "--fall": "76px",
                    "--drift": "8px",
                    animationDelay: "2.20s",
                  }}
                ></i>
                <i
                  style={{
                    left: "53%",
                    width: "6px",
                    height: "6px",
                    "--fall": "129px",
                    "--drift": "37px",
                    animationDelay: "2.26s",
                  }}
                ></i>
                {"\r\n          "}
              </div>
              {"\r\n          "}
              <img
                className="re-dateElephant re-left"
                src={w.reElephantLeft}
                alt=""
              />
              {"\r\n          "}
              <div className="re-plaques" aria-live="polite">
                {"\r\n            "}
                <div className="re-plaque">
                  {"\r\n              "}
                  <span className="re-tab">{w.reDate}</span>
                  <svg
                    className="re-plaqueShape"
                    viewBox="0 0 200 140"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {"\r\n                "}
                    <path
                      d="M24 8 H176 A16 16 0 0 0 192 24 V56 Q184 70 192 84 V116 A16 16 0 0 0 176 132 H24 A16 16 0 0 0 8 116 V84 Q16 70 8 56 V24 A16 16 0 0 0 24 8 Z"
                      fill="url(#plaqueFill)"
                      stroke="#d9b06a"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                    ></path>
                    {"\r\n                "}
                    <defs>
                      {"\r\n                  "}
                      <radialGradient id="plaqueFill" cx=".5" cy=".35" r=".75">
                        {"\r\n                    "}
                        <stop offset="0" stopColor="#8e1a44"></stop>
                        {"\r\n                    "}
                        <stop offset="1" stopColor="#5a0c28"></stop>
                        {"\r\n                  "}
                      </radialGradient>
                      {"\r\n                "}
                    </defs>
                  </svg>
                  <b>
                    <span className="re-reel" style={{ "--n": "9" }}>
                      <span>{"03"}</span>
                      <span>{"17"}</span>
                      <span>{"25"}</span>
                      <span>{"08"}</span>
                      <span>{"21"}</span>
                      <span>{"14"}</span>
                      <span>{"02"}</span>
                      <span>{"27"}</span>
                      <span>{"11"}</span>
                    </span>
                  </b>
                  {"\r\n            "}
                </div>
                {"\r\n            "}
                <div className="re-plaque">
                  {"\r\n              "}
                  <span className="re-tab">{w.reMonth}</span>
                  <svg
                    className="re-plaqueShape"
                    viewBox="0 0 200 140"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {"\r\n                "}
                    <path
                      d="M24 8 H176 A16 16 0 0 0 192 24 V56 Q184 70 192 84 V116 A16 16 0 0 0 176 132 H24 A16 16 0 0 0 8 116 V84 Q16 70 8 56 V24 A16 16 0 0 0 24 8 Z"
                      fill="url(#plaqueFill)"
                      stroke="#d9b06a"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                    ></path>
                    {"\r\n                "}
                    <defs>
                      {"\r\n                  "}
                      <radialGradient id="plaqueFill" cx=".5" cy=".35" r=".75">
                        {"\r\n                    "}
                        <stop offset="0" stopColor="#8e1a44"></stop>
                        {"\r\n                    "}
                        <stop offset="1" stopColor="#5a0c28"></stop>
                        {"\r\n                  "}
                      </radialGradient>
                      {"\r\n                "}
                    </defs>
                  </svg>
                  <b>
                    <span className="re-reel" style={{ "--n": "9" }}>
                      <span>{"MAR"}</span>
                      <span>{"AUG"}</span>
                      <span>{"JAN"}</span>
                      <span>{"SEP"}</span>
                      <span>{"MAY"}</span>
                      <span>{"DEC"}</span>
                      <span>{"FEB"}</span>
                      <span>{"JUN"}</span>
                      <span>{"OCT"}</span>
                    </span>
                  </b>
                  {"\r\n            "}
                </div>
                {"\r\n            "}
                <div className="re-plaque">
                  {"\r\n              "}
                  <span className="re-tab">{w.reYear}</span>
                  <svg
                    className="re-plaqueShape"
                    viewBox="0 0 200 140"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {"\r\n                "}
                    <path
                      d="M24 8 H176 A16 16 0 0 0 192 24 V56 Q184 70 192 84 V116 A16 16 0 0 0 176 132 H24 A16 16 0 0 0 8 116 V84 Q16 70 8 56 V24 A16 16 0 0 0 24 8 Z"
                      fill="url(#plaqueFill)"
                      stroke="#d9b06a"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                    ></path>
                    {"\r\n                "}
                    <defs>
                      {"\r\n                  "}
                      <radialGradient id="plaqueFill" cx=".5" cy=".35" r=".75">
                        {"\r\n                    "}
                        <stop offset="0" stopColor="#8e1a44"></stop>
                        {"\r\n                    "}
                        <stop offset="1" stopColor="#5a0c28"></stop>
                        {"\r\n                  "}
                      </radialGradient>
                      {"\r\n                "}
                    </defs>
                  </svg>
                  <b>
                    <span className="re-reel" style={{ "--n": "7" }}>
                      <span>{"2025"}</span>
                      <span>{"2029"}</span>
                      <span>{"2024"}</span>
                      <span>{"2028"}</span>
                      <span>{"2026"}</span>
                      <span>{"2030"}</span>
                      <span>{"2027"}</span>
                    </span>
                  </b>
                  {"\r\n            "}
                </div>
                {"\r\n          "}
              </div>
              {"\r\n          "}
              <img
                className="re-dateElephant re-right"
                src={w.reElephantRight}
                alt=""
              />
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <label htmlFor="reveal-date" className="re-button re-revealBtn">
              <span>{w.reReveal}</span>
            </label>
            {"\r\n        "}
            <div className="re-afterReveal">
              {"\r\n          "}
              <p className="re-save">{w.reSaveDate}</p>
              {"\r\n          "}
              <p className="re-when">{"Monday · 7:00 pm"}</p>
              {"\r\n          "}
              <a
                className="re-button"
                href="https://calendar.google.com/calendar/render?action=TEMPLATE&text=Kaushik+%26+Ankita+%E2%80%94+Wedding&dates=20271011T133000Z%2F20271011T173000Z&location=The+Lotus+Palace+%E2%80%94+Sample+Venue%2C+Lake+Pichola+Road%2C+Udaipur%2C+Rajasthan"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>{w.reCalendar}</span>
              </a>
              {"\r\n          "}
              <div
                className="re-count"
                aria-label="Countdown to the wedding"
                data-countdown="2027-10-11T19:00:00+05:30"
              >
                {"\r\n            "}
                <div>
                  <b data-unit="days">{"--"}</b>
                  <span>{w.reDays}</span>
                </div>
                {"\r\n            "}
                <div>
                  <b data-unit="hours">{"--"}</b>
                  <span>{w.reHours}</span>
                </div>
                {"\r\n            "}
                <div>
                  <b data-unit="minutes">{"--"}</b>
                  <span>{w.reMinutes}</span>
                </div>
                {"\r\n            "}
                <div>
                  <b data-unit="seconds">{"--"}</b>
                  <span>{w.reSeconds}</span>
                </div>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n      "}
          </section>
          {"\r\n      "}
          <section className="re-pavilionSec" aria-hidden="true">
            {"\r\n        "}
            <div className="re-pavilionStage">
              {"\r\n          "}
              <div className="re-pavilion" data-reveal="zoom">
                {"\r\n            "}
                <figure className="re-gardenFrame">
                  <img
                    src={w.reGarden}
                    alt=""
                    loading="lazy"
                  />
                  <i className="re-fc re-fcTL"></i>
                  <i className="re-fc re-fcTR"></i>
                  <i className="re-fc re-fcBL"></i>
                  <i className="re-fc re-fcBR"></i>
                </figure>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <div className="re-divider">
              {"\r\n          "}
              <i></i>
              <svg
                className="re-dividerLotus"
                viewBox="0 0 200 110"
                aria-hidden="true"
              >
                {"\r\n            "}
                <g fill="#4f7f46">
                  {"\r\n              "}
                  <path d="M100 96 C 70 96, 34 86, 8 64 C 40 70, 72 80, 100 96Z"></path>
                  {"\r\n              "}
                  <path d="M100 96 C 130 96, 166 86, 192 64 C 160 70, 128 80, 100 96Z"></path>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g fill="#3a623b">
                  {"\r\n              "}
                  <path d="M100 98 C 76 104, 52 104, 30 96 C 52 94, 78 94, 100 98Z"></path>
                  {"\r\n              "}
                  <path d="M100 98 C 124 104, 148 104, 170 96 C 148 94, 122 94, 100 98Z"></path>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g fill="#8f1532">
                  {"\r\n              "}
                  <path d="M100 92 C 78 84, 62 66, 58 40 C 78 52, 94 70, 100 92Z"></path>
                  {"\r\n              "}
                  <path d="M100 92 C 122 84, 138 66, 142 40 C 122 52, 106 70, 100 92Z"></path>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g fill="#b3203f">
                  {"\r\n              "}
                  <path d="M100 92 C 84 76, 78 52, 84 26 C 96 44, 102 68, 100 92Z"></path>
                  {"\r\n              "}
                  <path d="M100 92 C 116 76, 122 52, 116 26 C 104 44, 98 68, 100 92Z"></path>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <path
                  d="M100 92 C 90 70, 90 36, 100 8 C 110 36, 110 70, 100 92Z"
                  fill="#d8344f"
                ></path>
                {"\r\n            "}
                <path
                  d="M100 86 C 95 66, 95 40, 100 20"
                  stroke="#f6b8c4"
                  strokeWidth="1.4"
                  fill="none"
                  opacity=".7"
                ></path>
                {"\r\n            "}
                <g fill="#e6b44c">
                  {"\r\n              "}
                  <circle cx="70" cy="30" r="3"></circle>
                  {"\r\n              "}
                  <circle cx="130" cy="30" r="3"></circle>
                  {"\r\n              "}
                  <circle cx="100" cy="2" r="2.4"></circle>
                  {"\r\n            "}
                </g>
              </svg>
              <i></i>
              {"\r\n        "}
            </div>
            {"\r\n      "}
          </section>
          {"\r\n      "}
          <section className="re-wallSec">
            {"\r\n        "}
            <p className="re-eyebrow">{w.reStory}</p>
            {"\r\n        "}
            <h2 className="re-title">{w.rePhotos}</h2>
            {"\r\n        "}
            <div className="re-photoWall">
              {"\r\n          "}
              <div className="re-strip">
                {"\r\n            "}
                <div className="re-track">
                  {"\r\n              "}
                  <i className="re-rail" aria-hidden="true"></i>
                  {"\r\n              "}
                  <figure
                    className="re-hung re-tallFrame"
                    style={{ "--sway": "-1", "--drop": "64px" }}
                  >
                    {"\r\n                "}
                    <i className="re-ring" aria-hidden="true"></i>
                    <svg
                      className="re-cord"
                      viewBox="0 0 100 40"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#7a1430"
                        strokeWidth="2.4"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#e46a86"
                        strokeWidth="1.1"
                        strokeDasharray="2 3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                "}
                    </svg>
                    {"\r\n                "}
                    <div className="re-bevel">
                      {"\r\n                  "}
                      <div className="re-mat">
                        {"\r\n                    "}
                        <img
                          src="/invites/royal-elephant/assets/photos/couple-pearl-tide.webp"
                          alt="Kaushik and Ankita"
                          loading="lazy"
                          draggable="false"
                        />
                        {"\r\n                    "}
                        <figcaption>{w.reCaption1}</figcaption>
                        {"\r\n                  "}
                      </div>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </figure>
                  {"\r\n              "}
                  <figure
                    className="re-hung re-wideFrame"
                    style={{ "--sway": "-1", "--drop": "58px" }}
                  >
                    {"\r\n                "}
                    <i className="re-ring" aria-hidden="true"></i>
                    <svg
                      className="re-cord"
                      viewBox="0 0 100 40"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#7a1430"
                        strokeWidth="2.4"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#e46a86"
                        strokeWidth="1.1"
                        strokeDasharray="2 3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                "}
                    </svg>
                    {"\r\n                "}
                    <div className="re-bevel">
                      {"\r\n                  "}
                      <div className="re-mat">
                        {"\r\n                    "}
                        <img
                          src="/invites/royal-elephant/assets/photos/couple-tamil-jasmine.webp"
                          alt="Kaushik and Ankita"
                          loading="lazy"
                          draggable="false"
                        />
                        {"\r\n                    "}
                        <figcaption>{w.reCaption2}</figcaption>
                        {"\r\n                  "}
                      </div>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </figure>
                  {"\r\n              "}
                  <figure
                    className="re-hung re-noteFrame"
                    style={{ "--sway": "1", "--drop": "92px" }}
                  >
                    {"\r\n                "}
                    <i className="re-ring" aria-hidden="true"></i>
                    <svg
                      className="re-cord"
                      viewBox="0 0 100 40"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#7a1430"
                        strokeWidth="2.4"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#e46a86"
                        strokeWidth="1.1"
                        strokeDasharray="2 3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                "}
                    </svg>
                    {"\r\n                "}
                    <div className="re-bevel">
                      {"\r\n                  "}
                      <div className="re-mat">
                        {"\r\n                    "}
                        <blockquote>{w.reNote}</blockquote>
                        {"\r\n                  "}
                      </div>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </figure>
                  {"\r\n              "}
                  <figure
                    className="re-hung re-wideFrame"
                    style={{ "--sway": "1", "--drop": "62px" }}
                  >
                    {"\r\n                "}
                    <i className="re-ring" aria-hidden="true"></i>
                    <svg
                      className="re-cord"
                      viewBox="0 0 100 40"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#7a1430"
                        strokeWidth="2.4"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#e46a86"
                        strokeWidth="1.1"
                        strokeDasharray="2 3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                "}
                    </svg>
                    {"\r\n                "}
                    <div className="re-bevel">
                      {"\r\n                  "}
                      <div className="re-mat">
                        {"\r\n                    "}
                        <img
                          src="/invites/royal-elephant/assets/photos/couple-rosewood-vows.webp"
                          alt="Kaushik and Ankita"
                          loading="lazy"
                          draggable="false"
                        />
                        {"\r\n                    "}
                        <figcaption>{w.reCaption3}</figcaption>
                        {"\r\n                  "}
                      </div>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </figure>
                  {"\r\n              "}
                  <figure
                    className="re-hung re-tallFrame"
                    style={{ "--sway": "-1", "--drop": "70px" }}
                  >
                    {"\r\n                "}
                    <i className="re-ring" aria-hidden="true"></i>
                    <svg
                      className="re-cord"
                      viewBox="0 0 100 40"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#7a1430"
                        strokeWidth="2.4"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#e46a86"
                        strokeWidth="1.1"
                        strokeDasharray="2 3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                "}
                    </svg>
                    {"\r\n                "}
                    <div className="re-bevel">
                      {"\r\n                  "}
                      <div className="re-mat">
                        {"\r\n                    "}
                        <img
                          src="/invites/royal-elephant/assets/photos/couple-rajasthani-gulabi.webp"
                          alt="Kaushik and Ankita"
                          loading="lazy"
                          draggable="false"
                        />
                        {"\r\n                    "}
                        <figcaption>{w.reCaption4}</figcaption>
                        {"\r\n                  "}
                      </div>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </figure>
                  {"\r\n              "}
                  <figure
                    className="re-hung re-noteFrame"
                    style={{ "--sway": "1", "--drop": "96px" }}
                  >
                    {"\r\n                "}
                    <i className="re-ring" aria-hidden="true"></i>
                    <svg
                      className="re-cord"
                      viewBox="0 0 100 40"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#7a1430"
                        strokeWidth="2.4"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M18 40 L50 3 L82 40"
                        fill="none"
                        stroke="#e46a86"
                        strokeWidth="1.1"
                        strokeDasharray="2 3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                "}
                    </svg>
                    {"\r\n                "}
                    <div className="re-bevel">
                      {"\r\n                  "}
                      <div className="re-mat">
                        <blockquote>
                          {"Two Hearts One Journey A Lifetime Together"}
                        </blockquote>
                      </div>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </figure>
                  {"\r\n            "}
                </div>
                {"\r\n          "}
              </div>
              {"\r\n          "}
              <div className="re-wallNav">
                {"\r\n            "}
                <button
                  type="button"
                  className="re-arrow"
                  aria-label="Previous"
                >
                  {"‹"}
                </button>
                <span className="re-swipe">{w.reSwipe}</span>
                <button type="button" className="re-arrow" aria-label="Next">
                  {"›"}
                </button>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n      "}
          </section>
          {"\r\n      "}
          <section className="re-events" id="celebrations">
            {"\r\n        "}
            <img
              className="re-cornerL"
              src={w.reCorner}
              alt=""
              aria-hidden="true"
            />
            {"\r\n        "}
            <img
              className="re-cornerR"
              src={w.reCorner}
              alt=""
              aria-hidden="true"
            />
            {"\r\n        "}
            <p className="re-eyebrow re-light">{w.reJoinUs}</p>
            {"\r\n        "}
            <h2 className="re-title re-light">{w.reCelebrations}</h2>
            {"\r\n        "}
            <span className="re-rule" aria-hidden="true">
              <i></i>
              <b>{"❖"}</b>
              <i></i>
            </span>
            {"\r\n        "}
            <div>
              {"\r\n          "}
              <div className="re-eventGrid">
                {"\r\n            "}
                <article
                  className="re-ceremony"
                  data-reveal="rise"
                  style={{ "--d": "0s" }}
                >
                  {"\r\n              "}
                  <div className="re-archBox">
                    {"\r\n                "}
                    <svg
                      className="re-archTop"
                      viewBox="0 0 300 200"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200 Z"
                        fill="#fcecd2"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        fill="none"
                        stroke="#7a4a20"
                        strokeWidth="3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        transform="translate(150 200) scale(0.955 0.962) translate(-150 -200)"
                        fill="none"
                        stroke="#b9895a"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                    </svg>
                    <img
                      className="re-cardPhoto"
                      src="/invites/royal-elephant/assets/ceremonies/ring.webp"
                      alt=""
                      loading="lazy"
                    />
                    {"\r\n              "}
                  </div>
                  {"\r\n              "}
                  <div className="re-ceremonyBody">
                    {"\r\n                "}
                    <h3>{"Ring Ceremony"}</h3>
                    {"\r\n                "}
                    <div className="re-locRow">
                      {"\r\n                  "}
                      <span>{"Verma Residence"}</span>
                      <a
                        className="re-pinBtn"
                        href="https://www.google.com/maps/search/?api=1&query=Verma%20Residence%2C%20Lake%20Pichola%20Road%2C%20Udaipur%2C%20Rajasthan"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Map: Verma Residence"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          {"\r\n                      "}
                          <path
                            d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"
                            fill="currentColor"
                          ></path>
                        </svg>
                      </a>
                      {"\r\n                "}
                    </div>
                    {"\r\n                "}
                    <div className="re-whenRow">
                      <b>{"Sat, 9th Oct 2027"}</b>
                      <small>{"7 PM"}</small>
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </article>
                {"\r\n            "}
                <article
                  className="re-ceremony"
                  data-reveal="rise"
                  style={{ "--d": "0.22s" }}
                >
                  {"\r\n              "}
                  <div className="re-archBox">
                    {"\r\n                "}
                    <svg
                      className="re-archTop"
                      viewBox="0 0 300 200"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200 Z"
                        fill="#fcecd2"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        fill="none"
                        stroke="#7a4a20"
                        strokeWidth="3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        transform="translate(150 200) scale(0.955 0.962) translate(-150 -200)"
                        fill="none"
                        stroke="#b9895a"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                    </svg>
                    <img
                      className="re-cardPhoto"
                      src="/invites/royal-elephant/assets/ceremonies/mehendi.webp"
                      alt=""
                      loading="lazy"
                    />
                    {"\r\n              "}
                  </div>
                  {"\r\n              "}
                  <div className="re-ceremonyBody">
                    {"\r\n                "}
                    <h3>{"Mehendi"}</h3>
                    {"\r\n                "}
                    <div className="re-locRow">
                      {"\r\n                  "}
                      <span>{"The Lotus Lawns"}</span>
                      <a
                        className="re-pinBtn"
                        href="https://www.google.com/maps/search/?api=1&query=The%20Lotus%20Lawns%2C%20Lake%20Pichola%20Road%2C%20Udaipur%2C%20Rajasthan"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Map: The Lotus Lawns"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          {"\r\n                      "}
                          <path
                            d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"
                            fill="currentColor"
                          ></path>
                        </svg>
                      </a>
                      {"\r\n                "}
                    </div>
                    {"\r\n                "}
                    <div className="re-whenRow">
                      <b>{"Sun, 10th Oct 2027"}</b>
                      <small>{"11 AM"}</small>
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </article>
                {"\r\n            "}
                <article
                  className="re-ceremony"
                  data-reveal="rise"
                  style={{ "--d": "0.44s" }}
                >
                  {"\r\n              "}
                  <div className="re-archBox">
                    {"\r\n                "}
                    <svg
                      className="re-archTop"
                      viewBox="0 0 300 200"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200 Z"
                        fill="#fcecd2"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        fill="none"
                        stroke="#7a4a20"
                        strokeWidth="3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        transform="translate(150 200) scale(0.955 0.962) translate(-150 -200)"
                        fill="none"
                        stroke="#b9895a"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                    </svg>
                    <img
                      className="re-cardPhoto"
                      src="/invites/royal-elephant/assets/ceremonies/haldi.webp"
                      alt=""
                      loading="lazy"
                    />
                    {"\r\n              "}
                  </div>
                  {"\r\n              "}
                  <div className="re-ceremonyBody">
                    {"\r\n                "}
                    <h3>{"Haldi"}</h3>
                    {"\r\n                "}
                    <div className="re-locRow">
                      {"\r\n                  "}
                      <span>{"The Lotus Lawns"}</span>
                      <a
                        className="re-pinBtn"
                        href="https://www.google.com/maps/search/?api=1&query=The%20Lotus%20Lawns%2C%20Lake%20Pichola%20Road%2C%20Udaipur%2C%20Rajasthan"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Map: The Lotus Lawns"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          {"\r\n                      "}
                          <path
                            d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"
                            fill="currentColor"
                          ></path>
                        </svg>
                      </a>
                      {"\r\n                "}
                    </div>
                    {"\r\n                "}
                    <div className="re-whenRow">
                      <b>{"Sun, 10th Oct 2027"}</b>
                      <small>{"4 PM"}</small>
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </article>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <div>
              {"\r\n          "}
              <div className="re-rowDivider" aria-hidden="true">
                {"\r\n            "}
                <i></i>
                <svg
                  className="re-rowFiligree"
                  viewBox="0 0 300 100"
                  aria-hidden="true"
                >
                  {"\r\n              "}
                  <g>
                    {"\r\n                "}
                    <g
                      fill="none"
                      stroke="#d9a646"
                      strokeWidth="3"
                      strokeLinecap="round"
                    >
                      {"\r\n                  "}
                      <path d="M150 50 C 130 50, 120 36, 104 36 C 88 36, 82 50, 92 56 C 100 60, 106 52, 100 47"></path>
                      {"\r\n                  "}
                      <path d="M104 36 C 80 26, 60 40, 52 50 C 44 60, 30 62, 22 54 C 16 46, 26 38, 32 44"></path>
                      {"\r\n                  "}
                      <path d="M60 52 C 52 66, 36 70, 26 64"></path>
                      {"\r\n                  "}
                      <path
                        d="M150 54 C 124 62, 98 66, 72 60"
                        strokeWidth="2"
                      ></path>
                      {"\r\n                "}
                    </g>
                    {"\r\n                "}
                    <g fill="#5a8a4e">
                      {"\r\n                  "}
                      <path d="M118 44 c 6 -10 18 -10 22 -6 c -6 6 -14 8 -22 6z"></path>
                      {"\r\n                  "}
                      <path d="M76 40 c 4 -10 16 -12 22 -8 c -6 6 -14 9 -22 8z"></path>
                      {"\r\n                  "}
                      <path d="M40 58 c 2 -8 12 -12 18 -8 c -4 6 -12 9 -18 8z"></path>
                      {"\r\n                "}
                    </g>
                    {"\r\n                "}
                    <circle cx="22" cy="54" r="4" fill="#d9a646"></circle>
                    {"\r\n                "}
                    <path d="M8 50 l-8 4 l8 4z" fill="#d9a646"></path>
                    {"\r\n              "}
                  </g>
                  {"\r\n              "}
                  <g transform="translate(300 0) scale(-1 1)">
                    {"\r\n                "}
                    <g>
                      {"\r\n                  "}
                      <g
                        fill="none"
                        stroke="#d9a646"
                        strokeWidth="3"
                        strokeLinecap="round"
                      >
                        {"\r\n                    "}
                        <path d="M150 50 C 130 50, 120 36, 104 36 C 88 36, 82 50, 92 56 C 100 60, 106 52, 100 47"></path>
                        {"\r\n                    "}
                        <path d="M104 36 C 80 26, 60 40, 52 50 C 44 60, 30 62, 22 54 C 16 46, 26 38, 32 44"></path>
                        {"\r\n                    "}
                        <path d="M60 52 C 52 66, 36 70, 26 64"></path>
                        {"\r\n                    "}
                        <path
                          d="M150 54 C 124 62, 98 66, 72 60"
                          strokeWidth="2"
                        ></path>
                        {"\r\n                  "}
                      </g>
                      {"\r\n                  "}
                      <g fill="#5a8a4e">
                        {"\r\n                    "}
                        <path d="M118 44 c 6 -10 18 -10 22 -6 c -6 6 -14 8 -22 6z"></path>
                        {"\r\n                    "}
                        <path d="M76 40 c 4 -10 16 -12 22 -8 c -6 6 -14 9 -22 8z"></path>
                        {"\r\n                    "}
                        <path d="M40 58 c 2 -8 12 -12 18 -8 c -4 6 -12 9 -18 8z"></path>
                        {"\r\n                  "}
                      </g>
                      {"\r\n                  "}
                      <circle cx="22" cy="54" r="4" fill="#d9a646"></circle>
                      {"\r\n                  "}
                      <path d="M8 50 l-8 4 l8 4z" fill="#d9a646"></path>
                      {"\r\n                "}
                    </g>
                    {"\r\n              "}
                  </g>
                  {"\r\n              "}
                  <g transform="translate(150 54)">
                    {"\r\n                "}
                    <path
                      transform="scale(-1 1)"
                      d="M0 12 C -18 10, -30 -2, -32 -14 C -16 -10, -4 -2, 0 12Z"
                      fill="#e98aa5"
                      stroke="#b9556d"
                      strokeWidth=".8"
                    ></path>
                    {"\r\n                "}
                    <path
                      transform="scale(1 1)"
                      d="M0 12 C -18 10, -30 -2, -32 -14 C -16 -10, -4 -2, 0 12Z"
                      fill="#e98aa5"
                      stroke="#b9556d"
                      strokeWidth=".8"
                    ></path>
                    {"\r\n                "}
                    <path
                      transform="scale(-1 1)"
                      d="M0 12 C -12 4, -18 -12, -14 -26 C -4 -16, 2 -4, 0 12Z"
                      fill="#f2a3b6"
                      stroke="#c0607a"
                      strokeWidth=".8"
                    ></path>
                    {"\r\n                "}
                    <path
                      transform="scale(1 1)"
                      d="M0 12 C -12 4, -18 -12, -14 -26 C -4 -16, 2 -4, 0 12Z"
                      fill="#f2a3b6"
                      stroke="#c0607a"
                      strokeWidth=".8"
                    ></path>
                    {"\r\n                "}
                    <path
                      d="M0 12 C -8 0, -8 -20, 0 -36 C 8 -20, 8 0, 0 12Z"
                      fill="#fbd3dc"
                      stroke="#c0607a"
                      strokeWidth=".8"
                    ></path>
                    {"\r\n                "}
                    <path
                      d="M-26 14 C -10 20, 10 20, 26 14"
                      stroke="#d9a646"
                      strokeWidth="3"
                      fill="none"
                    ></path>
                    {"\r\n                "}
                    <circle cx="0" cy="22" r="4" fill="#d9a646"></circle>
                    {"\r\n              "}
                  </g>
                </svg>
                <i></i>
                {"\r\n          "}
              </div>
              {"\r\n          "}
              <div className="re-eventGrid">
                {"\r\n            "}
                <article
                  className="re-ceremony"
                  data-reveal="rise"
                  style={{ "--d": "0s" }}
                >
                  {"\r\n              "}
                  <div className="re-archBox">
                    {"\r\n                "}
                    <svg
                      className="re-archTop"
                      viewBox="0 0 300 200"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200 Z"
                        fill="#fcecd2"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        fill="none"
                        stroke="#7a4a20"
                        strokeWidth="3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        transform="translate(150 200) scale(0.955 0.962) translate(-150 -200)"
                        fill="none"
                        stroke="#b9895a"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                    </svg>
                    <img
                      className="re-cardPhoto"
                      src="/invites/royal-elephant/assets/ceremonies/sangeet.webp"
                      alt=""
                      loading="lazy"
                    />
                    {"\r\n              "}
                  </div>
                  {"\r\n              "}
                  <div className="re-ceremonyBody">
                    {"\r\n                "}
                    <h3>{"Sangeet"}</h3>
                    {"\r\n                "}
                    <div className="re-locRow">
                      {"\r\n                  "}
                      <span>{"Darbar Hall"}</span>
                      <a
                        className="re-pinBtn"
                        href="https://www.google.com/maps/search/?api=1&query=Darbar%20Hall%2C%20Lake%20Pichola%20Road%2C%20Udaipur%2C%20Rajasthan"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Map: Darbar Hall"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          {"\r\n                      "}
                          <path
                            d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"
                            fill="currentColor"
                          ></path>
                        </svg>
                      </a>
                      {"\r\n                "}
                    </div>
                    {"\r\n                "}
                    <div className="re-whenRow">
                      <b>{"Sun, 10th Oct 2027"}</b>
                      <small>{"8 PM"}</small>
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </article>
                {"\r\n            "}
                <article
                  className="re-ceremony"
                  data-reveal="rise"
                  style={{ "--d": "0.22s" }}
                >
                  {"\r\n              "}
                  <div className="re-archBox">
                    {"\r\n                "}
                    <svg
                      className="re-archTop"
                      viewBox="0 0 300 200"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200 Z"
                        fill="#fcecd2"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        fill="none"
                        stroke="#7a4a20"
                        strokeWidth="3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        transform="translate(150 200) scale(0.955 0.962) translate(-150 -200)"
                        fill="none"
                        stroke="#b9895a"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                    </svg>
                    <img
                      className="re-cardPhoto"
                      src="/invites/royal-elephant/assets/ceremonies/vivaah.webp"
                      alt=""
                      loading="lazy"
                    />
                    {"\r\n              "}
                  </div>
                  {"\r\n              "}
                  <div className="re-ceremonyBody">
                    {"\r\n                "}
                    <h3>{"Vivaah"}</h3>
                    {"\r\n                "}
                    <div className="re-locRow">
                      {"\r\n                  "}
                      <span>{"The Mandap Courtyard"}</span>
                      <a
                        className="re-pinBtn"
                        href="https://www.google.com/maps/search/?api=1&query=The%20Mandap%20Courtyard%2C%20Lake%20Pichola%20Road%2C%20Udaipur%2C%20Rajasthan"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Map: The Mandap Courtyard"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          {"\r\n                      "}
                          <path
                            d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"
                            fill="currentColor"
                          ></path>
                        </svg>
                      </a>
                      {"\r\n                "}
                    </div>
                    {"\r\n                "}
                    <div className="re-whenRow">
                      <b>{"Mon, 11th Oct 2027"}</b>
                      <small>{"7 PM"}</small>
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </article>
                {"\r\n            "}
                <article
                  className="re-ceremony"
                  data-reveal="rise"
                  style={{ "--d": "0.44s" }}
                >
                  {"\r\n              "}
                  <div className="re-archBox">
                    {"\r\n                "}
                    <svg
                      className="re-archTop"
                      viewBox="0 0 300 200"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200 Z"
                        fill="#fcecd2"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        fill="none"
                        stroke="#7a4a20"
                        strokeWidth="3"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                      {"\r\n                  "}
                      <path
                        d="M1.5 200 V84 C1.5 52 26 40 58 36 C96 31 124 24 138 12 C143 8 147 5 150 2 C153 5 157 8 162 12 C176 24 204 31 242 36 C274 40 298.5 52 298.5 84 V200"
                        transform="translate(150 200) scale(0.955 0.962) translate(-150 -200)"
                        fill="none"
                        stroke="#b9895a"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      ></path>
                    </svg>
                    <img
                      className="re-cardPhoto"
                      src="/invites/royal-elephant/assets/ceremonies/reception.webp"
                      alt=""
                      loading="lazy"
                    />
                    {"\r\n              "}
                  </div>
                  {"\r\n              "}
                  <div className="re-ceremonyBody">
                    {"\r\n                "}
                    <h3>{"Reception"}</h3>
                    {"\r\n                "}
                    <div className="re-locRow">
                      {"\r\n                  "}
                      <span>{"Darbar Hall"}</span>
                      <a
                        className="re-pinBtn"
                        href="https://www.google.com/maps/search/?api=1&query=Darbar%20Hall%2C%20Lake%20Pichola%20Road%2C%20Udaipur%2C%20Rajasthan"
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Map: Darbar Hall"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          {"\r\n                      "}
                          <path
                            d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"
                            fill="currentColor"
                          ></path>
                        </svg>
                      </a>
                      {"\r\n                "}
                    </div>
                    {"\r\n                "}
                    <div className="re-whenRow">
                      <b>{"Mon, 11th Oct 2027"}</b>
                      <small>{"9:30 PM"}</small>
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </article>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <div className="re-venue" data-reveal="up">
              {"\r\n          "}
              <div className="re-venueText">
                {"\r\n            "}
                <p className="re-eyebrow">{w.reVenue}</p>
                {"\r\n            "}
                <h3>{"The Lotus Palace — Sample Venue"}</h3>
                {"\r\n            "}
                <p>{"Lake Pichola Road, Udaipur, Rajasthan"}</p>
                {"\r\n          "}
              </div>
              {"\r\n          "}
              <div className="pt-map re-map">
                {"\r\n            "}
                <iframe
                  src="https://maps.google.com/maps?q=Udaipur%2C%20Rajasthan&z=15&output=embed"
                  title="Map — The Lotus Palace — Sample Venue"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                ></iframe>
                <a
                  className="pt-directions"
                  href="https://www.google.com/maps/dir/?api=1&destination=Udaipur%2C%20Rajasthan"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {w.reDirections}
                </a>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n        "}
            <svg
              className="re-torn"
              viewBox="0 0 1600 70"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {"\r\n          "}
              <path
                d="M0 70 V34 L40 28 L62 40 L96 22 L130 36 L168 18 L190 30 L236 24 L262 42 L300 26 L338 34 L360 16 L404 30 L440 22 L470 38 L512 20 L548 32 L580 24 L612 40 L650 18 L690 30 L720 22 L760 36 L800 20 L838 34 L872 24 L904 38 L946 18 L980 30 L1016 26 L1046 40 L1088 22 L1120 34 L1160 18 L1196 30 L1228 24 L1262 40 L1300 20 L1338 32 L1372 24 L1404 38 L1440 22 L1478 34 L1512 20 L1550 32 L1600 26 V70Z"
                fill="#fdf1df"
              ></path>
              {"\r\n          "}
              <path
                d="M0 40 L40 34 L62 46 L96 28 L130 42 L168 24 L190 36 L236 30 L262 48 L300 32 L338 40 L360 22 L404 36 L440 28 L470 44 L512 26 L548 38 L580 30 L612 46 L650 24 L690 36 L720 28 L760 42 L800 26 L838 40 L872 30 L904 44 L946 24 L980 36 L1016 32 L1046 46 L1088 28 L1120 40 L1160 24 L1196 36 L1228 30 L1262 46 L1300 26 L1338 38 L1372 30 L1404 44 L1440 28 L1478 40 L1512 26 L1550 38 L1600 32"
                fill="none"
                stroke="#e8d3b4"
                strokeWidth="3"
              ></path>
              {"\r\n        "}
            </svg>
            {"\r\n      "}
          </section>
          {"\r\n      "}
          <section className="re-paperSec">
            {"\r\n        "}
            <div className="re-scrollWrap">
              {"\r\n          "}
              <svg
                className="re-pendant"
                viewBox="0 0 120 320"
                aria-hidden="true"
              >
                {"\r\n            "}
                <path d="M60 6 V300" stroke="#d9a646" strokeWidth="2"></path>
                {"\r\n            "}
                <circle cx="60" cy="8" r="5" fill="#d9a646"></circle>
                {"\r\n            "}
                <path
                  d="M60 52 C 50 44, 50 30, 60 20 C 70 30, 70 44, 60 52Z"
                  fill="#e88aa0"
                  stroke="#b9556d"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 70) scale(1 1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 70) scale(-1 1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 112) scale(1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 112) scale(-1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <g transform="translate(26 96) scale(0.9)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g transform="translate(94 96) scale(0.9)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <circle
                  cx="60"
                  cy="168"
                  r="40"
                  fill="none"
                  stroke="#d9a646"
                  strokeWidth="2.5"
                ></circle>
                {"\r\n            "}
                <circle
                  cx="60"
                  cy="168"
                  r="34"
                  fill="none"
                  stroke="#d9a646"
                  strokeWidth="1"
                  strokeDasharray="2 4"
                ></circle>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(0 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(45 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(90 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(135 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(180 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(225 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(270 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(315 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(22 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(67 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(112 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(157 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(202 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(247 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(292 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(337 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <circle cx="60" cy="168" r="10" fill="#fbdde3"></circle>
                {"\r\n            "}
                <circle cx="60" cy="168" r="5" fill="#e6b44c"></circle>
                {"\r\n            "}
                <path
                  transform="translate(60 222) scale(1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 222) scale(-1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 258) scale(0.9 0.9) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 258) scale(-0.9 0.9) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <g transform="translate(30 236) scale(0.75)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g transform="translate(90 236) scale(0.75)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <path
                  d="M60 282 C 52 292, 54 306, 60 316 C 66 306, 68 292, 60 282Z"
                  fill="#d9a646"
                ></path>
                {"\r\n          "}
              </svg>
              {"\r\n          "}
              <div className="re-scroll">
                {"\r\n            "}
                <span className="re-rod" aria-hidden="true">
                  <i className="re-cap"></i>
                  <i className="re-bar"></i>
                  <i className="re-cap re-capR"></i>
                </span>
                {"\r\n            "}
                <div className="re-roll">
                  {"\r\n              "}
                  <div className="re-sheet">
                    {"\r\n                "}
                    <div className="re-sheetIn">
                      {"\r\n                  "}
                      <h2 className="re-noteTitle">
                        {w.reCompliments}
                      </h2>
                      {"\r\n                  "}
                      <ul className="re-compliments">
                        {"\r\n                    "}
                        <li>{"Shri Suresh Verma & Family (Chacha-Chachi)"}</li>
                        {"\r\n                    "}
                        <li>{"Shri Manoj Verma & Family (Tau-Tai)"}</li>
                        {"\r\n                    "}
                        <li>{"Smt. Asha Gupta & Family (Bua)"}</li>
                        {"\r\n                    "}
                        <li>{"Shri Rajendra Mehta & Family (Mama-Mami)"}</li>
                        {"\r\n                  "}
                      </ul>
                      {"\r\n                  "}
                      <svg
                        className="re-filigree"
                        viewBox="0 0 300 100"
                        aria-hidden="true"
                      >
                        {"\r\n                    "}
                        <g>
                          {"\r\n                      "}
                          <g
                            fill="none"
                            stroke="#d9a646"
                            strokeWidth="3"
                            strokeLinecap="round"
                          >
                            {"\r\n                        "}
                            <path d="M150 50 C 130 50, 120 36, 104 36 C 88 36, 82 50, 92 56 C 100 60, 106 52, 100 47"></path>
                            {"\r\n                        "}
                            <path d="M104 36 C 80 26, 60 40, 52 50 C 44 60, 30 62, 22 54 C 16 46, 26 38, 32 44"></path>
                            {"\r\n                        "}
                            <path d="M60 52 C 52 66, 36 70, 26 64"></path>
                            {"\r\n                        "}
                            <path
                              d="M150 54 C 124 62, 98 66, 72 60"
                              strokeWidth="2"
                            ></path>
                            {"\r\n                      "}
                          </g>
                          {"\r\n                      "}
                          <g fill="#5a8a4e">
                            {"\r\n                        "}
                            <path d="M118 44 c 6 -10 18 -10 22 -6 c -6 6 -14 8 -22 6z"></path>
                            {"\r\n                        "}
                            <path d="M76 40 c 4 -10 16 -12 22 -8 c -6 6 -14 9 -22 8z"></path>
                            {"\r\n                        "}
                            <path d="M40 58 c 2 -8 12 -12 18 -8 c -4 6 -12 9 -18 8z"></path>
                            {"\r\n                      "}
                          </g>
                          {"\r\n                      "}
                          <circle cx="22" cy="54" r="4" fill="#d9a646"></circle>
                          {"\r\n                      "}
                          <path d="M8 50 l-8 4 l8 4z" fill="#d9a646"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g transform="translate(300 0) scale(-1 1)">
                          {"\r\n                      "}
                          <g>
                            {"\r\n                        "}
                            <g
                              fill="none"
                              stroke="#d9a646"
                              strokeWidth="3"
                              strokeLinecap="round"
                            >
                              {"\r\n                          "}
                              <path d="M150 50 C 130 50, 120 36, 104 36 C 88 36, 82 50, 92 56 C 100 60, 106 52, 100 47"></path>
                              {"\r\n                          "}
                              <path d="M104 36 C 80 26, 60 40, 52 50 C 44 60, 30 62, 22 54 C 16 46, 26 38, 32 44"></path>
                              {"\r\n                          "}
                              <path d="M60 52 C 52 66, 36 70, 26 64"></path>
                              {"\r\n                          "}
                              <path
                                d="M150 54 C 124 62, 98 66, 72 60"
                                strokeWidth="2"
                              ></path>
                              {"\r\n                        "}
                            </g>
                            {"\r\n                        "}
                            <g fill="#5a8a4e">
                              {"\r\n                          "}
                              <path d="M118 44 c 6 -10 18 -10 22 -6 c -6 6 -14 8 -22 6z"></path>
                              {"\r\n                          "}
                              <path d="M76 40 c 4 -10 16 -12 22 -8 c -6 6 -14 9 -22 8z"></path>
                              {"\r\n                          "}
                              <path d="M40 58 c 2 -8 12 -12 18 -8 c -4 6 -12 9 -18 8z"></path>
                              {"\r\n                        "}
                            </g>
                            {"\r\n                        "}
                            <circle
                              cx="22"
                              cy="54"
                              r="4"
                              fill="#d9a646"
                            ></circle>
                            {"\r\n                        "}
                            <path d="M8 50 l-8 4 l8 4z" fill="#d9a646"></path>
                            {"\r\n                      "}
                          </g>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g transform="translate(150 54)">
                          {"\r\n                      "}
                          <path
                            transform="scale(-1 1)"
                            d="M0 12 C -18 10, -30 -2, -32 -14 C -16 -10, -4 -2, 0 12Z"
                            fill="#e98aa5"
                            stroke="#b9556d"
                            strokeWidth=".8"
                          ></path>
                          {"\r\n                      "}
                          <path
                            transform="scale(1 1)"
                            d="M0 12 C -18 10, -30 -2, -32 -14 C -16 -10, -4 -2, 0 12Z"
                            fill="#e98aa5"
                            stroke="#b9556d"
                            strokeWidth=".8"
                          ></path>
                          {"\r\n                      "}
                          <path
                            transform="scale(-1 1)"
                            d="M0 12 C -12 4, -18 -12, -14 -26 C -4 -16, 2 -4, 0 12Z"
                            fill="#f2a3b6"
                            stroke="#c0607a"
                            strokeWidth=".8"
                          ></path>
                          {"\r\n                      "}
                          <path
                            transform="scale(1 1)"
                            d="M0 12 C -12 4, -18 -12, -14 -26 C -4 -16, 2 -4, 0 12Z"
                            fill="#f2a3b6"
                            stroke="#c0607a"
                            strokeWidth=".8"
                          ></path>
                          {"\r\n                      "}
                          <path
                            d="M0 12 C -8 0, -8 -20, 0 -36 C 8 -20, 8 0, 0 12Z"
                            fill="#fbd3dc"
                            stroke="#c0607a"
                            strokeWidth=".8"
                          ></path>
                          {"\r\n                      "}
                          <path
                            d="M-26 14 C -10 20, 10 20, 26 14"
                            stroke="#d9a646"
                            strokeWidth="3"
                            fill="none"
                          ></path>
                          {"\r\n                      "}
                          <circle cx="0" cy="22" r="4" fill="#d9a646"></circle>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                  "}
                      </svg>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </div>
                {"\r\n            "}
                <span className="re-rod" aria-hidden="true">
                  <i className="re-cap"></i>
                  <i className="re-bar"></i>
                  <i className="re-cap re-capR"></i>
                </span>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n      "}
          </section>
          {"\r\n      "}
          <section className="re-paperSec">
            {"\r\n        "}
            <div className="re-scrollWrap">
              {"\r\n          "}
              <svg
                className="re-pendant"
                viewBox="0 0 120 320"
                aria-hidden="true"
              >
                {"\r\n            "}
                <path d="M60 6 V300" stroke="#d9a646" strokeWidth="2"></path>
                {"\r\n            "}
                <circle cx="60" cy="8" r="5" fill="#d9a646"></circle>
                {"\r\n            "}
                <path
                  d="M60 52 C 50 44, 50 30, 60 20 C 70 30, 70 44, 60 52Z"
                  fill="#e88aa0"
                  stroke="#b9556d"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 70) scale(1 1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 70) scale(-1 1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 112) scale(1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 112) scale(-1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <g transform="translate(26 96) scale(0.9)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g transform="translate(94 96) scale(0.9)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <circle
                  cx="60"
                  cy="168"
                  r="40"
                  fill="none"
                  stroke="#d9a646"
                  strokeWidth="2.5"
                ></circle>
                {"\r\n            "}
                <circle
                  cx="60"
                  cy="168"
                  r="34"
                  fill="none"
                  stroke="#d9a646"
                  strokeWidth="1"
                  strokeDasharray="2 4"
                ></circle>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(0 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(45 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(90 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(135 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(180 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(225 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(270 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="146"
                  rx="11"
                  ry="16"
                  transform="rotate(315 60 168)"
                  fill="#f2a3b6"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(22 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(67 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(112 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(157 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(202 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(247 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(292 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <ellipse
                  cx="60"
                  cy="154"
                  rx="8"
                  ry="12"
                  transform="rotate(337 60 168)"
                  fill="#f7c4cf"
                ></ellipse>
                {"\r\n            "}
                <circle cx="60" cy="168" r="10" fill="#fbdde3"></circle>
                {"\r\n            "}
                <circle cx="60" cy="168" r="5" fill="#e6b44c"></circle>
                {"\r\n            "}
                <path
                  transform="translate(60 222) scale(1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 222) scale(-1.1 1.1) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 258) scale(0.9 0.9) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <path
                  transform="translate(60 258) scale(-0.9 0.9) rotate(-38)"
                  d="M0 0 C 8 -7, 26 -8, 36 0 C 26 8, 8 7, 0 0Z"
                  fill="#5a8a4e"
                  stroke="#3a623b"
                  strokeWidth=".8"
                ></path>
                {"\r\n            "}
                <g transform="translate(30 236) scale(0.75)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <g transform="translate(90 236) scale(0.75)">
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(0)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(72)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(144)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(216)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <ellipse
                    cx="0"
                    cy="-7"
                    rx="5"
                    ry="8"
                    transform="rotate(288)"
                    fill="#f4a7bb"
                  ></ellipse>
                  {"\r\n              "}
                  <circle r="4" fill="#e6b44c"></circle>
                  {"\r\n            "}
                </g>
                {"\r\n            "}
                <path
                  d="M60 282 C 52 292, 54 306, 60 316 C 66 306, 68 292, 60 282Z"
                  fill="#d9a646"
                ></path>
                {"\r\n          "}
              </svg>
              {"\r\n          "}
              <div className="re-scroll">
                {"\r\n            "}
                <span className="re-rod" aria-hidden="true">
                  <i className="re-cap"></i>
                  <i className="re-bar"></i>
                  <i className="re-cap re-capR"></i>
                </span>
                {"\r\n            "}
                <div className="re-roll">
                  {"\r\n              "}
                  <div className="re-sheet">
                    {"\r\n                "}
                    <div className="re-sheetIn">
                      {"\r\n                  "}
                      <h2 className="re-noteTitle">{w.reNotes}</h2>
                      {"\r\n                  "}
                      <div className="re-noteItem">
                        {"\r\n                    "}
                        <h3>{"Dress Code"}</h3>
                        {"\r\n                    "}
                        <p>
                          {
                            "Mehendi: greens and florals. Sangeet: anything that sparkles. Wedding: jewel tones and gold."
                          }
                        </p>
                        {"\r\n                  "}
                      </div>
                      {"\r\n                  "}
                      <div className="re-noteItem">
                        {"\r\n                    "}
                        <h3>{"Gift Preference"}</h3>
                        {"\r\n                    "}
                        <p>
                          {
                            "Your blessings are the greatest gift we could ask for."
                          }
                        </p>
                        {"\r\n                  "}
                      </div>
                      {"\r\n                  "}
                      <div className="re-noteItem">
                        {"\r\n                    "}
                        <h3>{"Hashtag"}</h3>
                        {"\r\n                    "}
                        <p>{"Share your pictures with #AnKaForever"}</p>
                        {"\r\n                  "}
                      </div>
                      {"\r\n                  "}
                      <svg
                        className="re-sheetLotus"
                        viewBox="0 0 200 110"
                        aria-hidden="true"
                      >
                        {"\r\n                    "}
                        <g fill="#4f7f46">
                          {"\r\n                      "}
                          <path d="M100 96 C 70 96, 34 86, 8 64 C 40 70, 72 80, 100 96Z"></path>
                          {"\r\n                      "}
                          <path d="M100 96 C 130 96, 166 86, 192 64 C 160 70, 128 80, 100 96Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#3a623b">
                          {"\r\n                      "}
                          <path d="M100 98 C 76 104, 52 104, 30 96 C 52 94, 78 94, 100 98Z"></path>
                          {"\r\n                      "}
                          <path d="M100 98 C 124 104, 148 104, 170 96 C 148 94, 122 94, 100 98Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#8f1532">
                          {"\r\n                      "}
                          <path d="M100 92 C 78 84, 62 66, 58 40 C 78 52, 94 70, 100 92Z"></path>
                          {"\r\n                      "}
                          <path d="M100 92 C 122 84, 138 66, 142 40 C 122 52, 106 70, 100 92Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <g fill="#b3203f">
                          {"\r\n                      "}
                          <path d="M100 92 C 84 76, 78 52, 84 26 C 96 44, 102 68, 100 92Z"></path>
                          {"\r\n                      "}
                          <path d="M100 92 C 116 76, 122 52, 116 26 C 104 44, 98 68, 100 92Z"></path>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                    "}
                        <path
                          d="M100 92 C 90 70, 90 36, 100 8 C 110 36, 110 70, 100 92Z"
                          fill="#d8344f"
                        ></path>
                        {"\r\n                    "}
                        <path
                          d="M100 86 C 95 66, 95 40, 100 20"
                          stroke="#f6b8c4"
                          strokeWidth="1.4"
                          fill="none"
                          opacity=".7"
                        ></path>
                        {"\r\n                    "}
                        <g fill="#e6b44c">
                          {"\r\n                      "}
                          <circle cx="70" cy="30" r="3"></circle>
                          {"\r\n                      "}
                          <circle cx="130" cy="30" r="3"></circle>
                          {"\r\n                      "}
                          <circle cx="100" cy="2" r="2.4"></circle>
                          {"\r\n                    "}
                        </g>
                        {"\r\n                  "}
                      </svg>
                      {"\r\n                "}
                    </div>
                    {"\r\n              "}
                  </div>
                  {"\r\n            "}
                </div>
                {"\r\n            "}
                <span className="re-rod" aria-hidden="true">
                  <i className="re-cap"></i>
                  <i className="re-bar"></i>
                  <i className="re-cap re-capR"></i>
                </span>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n      "}
          </section>
          {"\r\n      "}
          {"\r\n      "}
          {rsvp && <div className="re-live">{rsvp}</div>}
          <footer className="re-closing">
            {"\n        "}
            <img
              className="re-closingPhoto"
              src={w.reClosingPhoto}
              alt=""
              loading="lazy"
            />
            {"\n        "}
            <div className="re-easel">
              {"\r\n          "}
              <div data-reveal="zoom">
                {"\r\n            "}
                <div className="re-board">
                  {"\n              "}
                  <span className="re-boardLabel">{w.reBoard}</span>
                  {"\r\n              "}
                  <p>{w.reClosing}</p>
                  {"\n            "}
                </div>
                {"\r\n          "}
              </div>
              {"\r\n        "}
            </div>
            {"\r\n      "}
          </footer>
          {"\r\n    "}
        </main>
        {"\r\n    "}

        {"\r\n  "}
      </div>
      {opened && !embeddedThumb && musicSrc && (
        <MusicToggle
          className="re-musicToggle"
          playing={music.playing}
          onToggle={music.toggle}
        />
      )}
    </PlatformChromeProvider>
  );
}
