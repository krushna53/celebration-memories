"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import s from "./EditPencils.module.css";

const PICTURE = "img, video, iframe, canvas";
const SMALL = 28, GAP = 4; // a small pencil, and the room around it
const EDGE = 66; // kept free for the sections' own pencils, down the right side (a phone has no room for that)
// where a pencil goes when its own place is taken; to the left last, as that is where the text is
const TRIES = [[0, 0], [1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [2, 0], [0, 2], [0, -2], [-1, 0], [-1, 1], [-1, -1], [-2, 0]];

/** The box this page scrolls in; null when that is the window. */
function scrollerOf(element) {
  for (let box = element.parentElement; box && box !== element.ownerDocument.body; box = box.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight) return box;
  }
  return null;
}

/** Where an element is on the screen (a text: its letters, not the whole line it stands on); null when it cannot be seen. */
function boxOf(element, whole = false) {
  if (!element) return null;
  const r = element.getBoundingClientRect(), style = getComputedStyle(element);
  if (!r.height || !r.width || style.visibility === "hidden") return null;
  const own = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  if (whole || element.matches(PICTURE) || style.overflow !== "visible") return own;
  const page = element.ownerDocument, range = page.createRange(), words = page.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let text = null;
  while (words.nextNode()) {
    range.selectNodeContents(words.currentNode);
    const w = range.getBoundingClientRect();
    if (w.width && w.height) text = text ? { left: Math.min(text.left, w.left), top: Math.min(text.top, w.top), right: Math.max(text.right, w.right), bottom: Math.max(text.bottom, w.bottom) } : { left: w.left, top: w.top, right: w.right, bottom: w.bottom };
  }
  return text ?? own;
}
/** Swings or floats for as long as the page is open (itself, or what it hangs on). */
function sways(element) {
  for (let one = element; one && one !== element.ownerDocument.body; one = one.parentElement) {
    if (one.getAnimations().some((move) => move.effect?.getTiming().iterations === Infinity)) return true;
  }
  return false;
}
const inside = (box, frame) => { const x = (box.left + box.right) / 2; return Boolean(frame) && x > frame.left && x < frame.right; };

// a click on these is their own, so their pencil always shows
const PLAYS = "iframe, video[controls]";
const CONTROLS = "a, button, input, select, textarea, summary, label, video[controls], [role=button]";
const holds = (r, x, y, room = 0) => x >= r.left - room && x <= r.left + r.width + room && y >= r.top - room && y <= r.top + r.height + room;
/** Lies over the page (a pop-up, a menu), so what is under it is not what was clicked. */
function overPage(target, element) {
  for (let one = target; one?.nodeType === 1 && !one.contains(element); one = one.parentElement) {
    if (one.matches("dialog") || getComputedStyle(one).position === "fixed") return true;
  }
  return false;
}

/**
 * Every pencil's place, measured from the corner of the layer it is in (what lies over the page has its own).
 * `last`: the boxes measured before, by pencil.
 */
function measureAll(spots, layer, openingLayer, last, elementOf) {
  const page = layer.ownerDocument, corner = layer.getBoundingClientRect(), openingCorner = openingLayer?.getBoundingClientRect() ?? corner;
  const sections = [], pieces = [], taken = [];
  const layout = (opening) => {
    const from = opening ? openingCorner : corner, width = from.width, phone = width < 600;
    return { from, width, phone, right: width - (phone ? 6 : EDGE) - SMALL };
  };
  const shown = spots.filter(({ id, label, selector, element: own, until, opening = false }) => {
    if (!selector && !own) return true;
    const element = own ?? page.querySelector(selector), r = element?.getBoundingClientRect();
    if (!r?.height || getComputedStyle(element).visibility === "hidden") return false;
    const end = until && page.querySelector(until)?.getBoundingClientRect(), { from } = layout(opening);
    const top = Math.round(r.top - from.top), height = Math.round((end?.height ? end.top : r.bottom) - r.top);
    return sections.push({ id, label, opening: Boolean(opening), top, height, small: height < 60, left: Math.round(r.left - from.left), right: Math.round(from.right - r.right) });
  });
  // two sections next to each other: the pencil of the left one goes on its own corner
  for (const one of sections) one.beside = sections.some((other) => other !== one && other.opening === one.opening && Math.abs(other.top - one.top) < 60 && other.left > one.left + 60 && other.right < one.right);
  for (const { opening = false, items } of shown) {
    const { from, width, phone, right } = layout(opening);
    const relative = (r) => ({ left: Math.round(r.left - from.left), top: Math.round(r.top - from.top), right: Math.round(r.right - from.left), bottom: Math.round(r.bottom - from.top) });
    // under a section's own pencil, where it rests
    const under = (x, y) => phone && x + SMALL > width - 62 && sections.some((one) => one.opening === opening && y + SMALL > one.top + 12 && y < one.top + 60);
    for (const { id: item, label: name, selector: find, elements, first, at: where, within, of, event } of items) {
      const frame = within && page.querySelector(within)?.getBoundingClientRect();
      const all = elements ?? [...page.querySelectorAll(find)], owners = event && [...new Set(all.map((one) => one.closest(of)))];
      all.slice(0, first ? 1 : undefined).forEach((one, n) => {
        const picture = where === "corner" || one.matches(PICTURE), seen = boxOf(one, picture);
        if (!seen || (within && !inside(seen, frame))) return;
        // the music button stays where it is while the page scrolls, and so does its pencil: it never makes way
        const fixed = getComputedStyle(one).position === "fixed";
        const key = `${item}#${n}`, now = relative(seen), old = !fixed && last.get(key);
        // leaves, flowers and hanging frames sway: their pencils stay put until they have really moved
        const moved = old && old.words === one.textContent ? Math.max(...["left", "top", "right", "bottom"].map((side) => Math.abs(old[side] - now[side]))) : Infinity;
        const at = moved < 2 || (moved < 18 && (picture || sways(one))) ? old : { ...now, words: one.textContent };
        last.set(key, at);
        elementOf.set(key, one);
        const [x, y] = picture ? [at.left + 8, at.top + 8] : where === "below" ? [(at.left + at.right - SMALL) / 2, at.bottom + GAP]
          : where === "left" ? [at.left - SMALL - GAP, (at.top + at.bottom - SMALL) / 2]
            // no room beside a wide text: under the end of its last line, not over its letters
            : at.right + GAP > right ? [right, at.bottom - 4] : [at.right + GAP, (at.top + at.bottom - SMALL) / 2];
        const clear = ([dx, dy]) => {
          const px = Math.min(Math.max(x, 8), right) + dx * (SMALL + GAP), py = Math.max(y, 8) + dy * (SMALL + GAP);
          const free = px >= 4 && px <= right + 1 && py >= 0 && !under(px, py)
            && taken.every((t) => t.opening !== opening || Math.abs(t.x - px) >= SMALL + GAP - 1 || Math.abs(t.y - py) >= SMALL + GAP - 1);
          return free ? { x: px, y: py } : null;
        };
        // the others show one at a time, so they need not make way for each other
        const always = opening || fixed || one.matches(PLAYS) || Boolean(one.querySelector(PLAYS));
        let place = null;
        if (always && !fixed) for (const step of TRIES) if ((place = clear(step))) break;
        place ??= { x: Math.min(Math.max(x, 8), right), y: Math.max(y, 8) };
        if (always && !fixed) taken.push({ ...place, opening });
        const around = of && one.closest(of), box = around ? relative(boxOf(around, true) ?? seen) : at;
        const dx = fixed ? from.left : 0, dy = fixed ? from.top : 0;
        // which of the events: as the page counts them, or the couple's own order when the design says so
        pieces.push({ key, id: event ? `${item}#${around.dataset.ceremony ?? owners.indexOf(around)}` : item, label: name, opening, picture, fixed, always, event: Boolean(event), own: { left: at.left, top: at.top, width: at.right - at.left, height: at.bottom - at.top }, x: Math.round(place.x + dx), y: Math.round(place.y + dy), box: { left: box.left + dx - 4, top: box.top + dy - 4, width: box.right - box.left + 8, height: box.bottom - box.top + 8 } });
      });
    }
  }
  return { sections, pieces };
}

const Pencil = ({ size }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
</svg>;

/** The pencils' own styles, for a page in another document (a design in a frame of its own). */
export function pencilStyles() {
  const names = Object.values(s);
  return [...document.styleSheets].flatMap((sheet) => {
    try { return [...sheet.cssRules]; } catch { return []; } // a font's stylesheet on another site
  }).filter((rule) => names.some((name) => rule.selectorText?.includes(`.${name}`))).map((rule) => rule.cssText).join("\n");
}

/**
 * Editing on the design shown in this document: a large pencil on every section, for all of it, and every text and
 * picture opens with a click or a tap on it; under the mouse it shows a small pencil. On an opening, where a tap opens
 * the invitation, and on what plays or stays on the screen, the small pencils always show. They sit in layers of their own over the page, so the designs know nothing about them.
 * Put it in the box the page scrolls with.
 * spots: where they go (lib/edit-spots.js), or a function that finds them on the page.
 * editing: the section, or the text or picture, being edited. top: how far from the top of the window a section's
 * pencil stays while the section is read. openingIn: what lies over everything while it is open (a dialog); the
 * pencils of the opening go inside it.
 * @param {{ spots: any, editing?: string, onEdit: (id: string) => void, top?: string, openingIn?: string }} props
 */
export default function EditPencils({ spots, editing = "", onEdit, top, openingIn }) {
  const layer = useRef(null), openingLayer = useRef(null);
  const boxes = useRef(new Map()), elements = useRef(new Map());
  const [host, setHost] = useState(null);
  const [{ sections, pieces }, setPlaces] = useState({ sections: [], pieces: [] });
  const [hot, setHot] = useState(""); // the text or picture under the mouse
  const latest = useRef({});
  latest.current = { sections, pieces, hot, onEdit };
  const found = (page) => (typeof spots === "function" ? spots(page) : spots);
  useEffect(() => {
    boxes.current = new Map();
    elements.current = new Map();
    const measure = () => {
      const page = layer.current?.ownerDocument;
      if (!page || page.hidden) return;
      setHost(openingIn ? page.querySelector(openingIn) : null);
      const next = measureAll(found(page), layer.current, openingLayer.current, boxes.current, elements.current);
      setPlaces((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    measure();
    // sections move as pictures load, the opening ends and the couple type
    const timer = window.setInterval(measure, 400);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spots, openingIn]);

  // the fields open at the bottom of the window, so bring what is edited up into view
  // (scrollIntoView would also move the page around the preview's frame)
  const view = () => layer.current.ownerDocument.defaultView;
  const bring = (down) => (scrollerOf(layer.current) ?? view()).scrollBy({ top: down, behavior: "smooth" });
  const editSection = (event, id) => {
    const pencil = event.currentTarget, start = (scrollerOf(layer.current)?.getBoundingClientRect().top ?? 0) + (parseFloat(getComputedStyle(pencil).top) || 14) - 14;
    const page = layer.current.ownerDocument, look = page.querySelector(found(page).find((spot) => spot.id === id)?.look || "nothing");
    const down = look ? look.getBoundingClientRect().top - start - 80 : pencil.parentElement.getBoundingClientRect().top - start;
    if (!host?.contains(pencil) && down > view().innerHeight * (look ? 0 : 0.2)) bring(down);
    onEdit(id);
  };
  const editPiece = ({ id, y, opening, fixed }) => {
    const top = layer.current.getBoundingClientRect().top + y;
    if (!(opening && host) && !fixed && top > view().innerHeight * 0.42) bring(top - view().innerHeight * 0.25);
    latest.current.onEdit(id);
  };
  useEffect(() => {
    const page = layer.current.ownerDocument, box = scrollerOf(layer.current);
    /** The text or picture at this point of the page, if the page has no use of its own for it. */
    const pieceAt = (event) => {
      const { sections: all, pieces: every, hot: shown } = latest.current, { target } = event;
      if (target?.nodeType !== 1 || (box && !box.contains(target)) || layer.current.contains(target) || openingLayer.current?.contains(target)) return null;
      if (all.some((one) => one.opening)) return null;
      const from = layer.current.getBoundingClientRect(), x = event.clientX - from.left, y = event.clientY - from.top;
      const open = every.filter((one) => !one.always);
      const size = ({ own }) => own.width * own.height;
      const on = open.filter((one) => holds(one.own, x, y, 4)).sort((a, b) => size(a) - size(b))[0]
        // on the way from the words to their pencil
        ?? open.find((one) => one.key === shown && holds({ left: one.x, top: one.y, width: SMALL, height: SMALL }, x, y, 8))
        ?? open.find((one) => one.event && holds(one.box, x, y));
      const element = on && elements.current.get(on.key);
      if (!element || overPage(target, element)) return null;
      const control = target.closest(CONTROLS);
      return control && !control.contains(element) && !element.contains(control) ? null : on;
    };
    let down = null;
    const press = (event) => { down = [event.clientX, event.clientY]; };
    const move = (event) => { if (event.pointerType !== "touch" && !layer.current.contains(event.target)) setHot(pieceAt(event)?.key ?? ""); };
    const leave = () => setHot("");
    const click = (event) => {
      // a swipe or a scratch is not a click
      if (down && Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 8) return;
      const piece = event.detail > 0 && pieceAt(event);
      if (!piece) return;
      event.preventDefault();
      event.stopPropagation();
      editPiece(piece);
    };
    page.addEventListener("pointerdown", press, true);
    page.addEventListener("pointermove", move, { capture: true, passive: true });
    page.documentElement.addEventListener("pointerleave", leave);
    page.addEventListener("click", click, true);
    return () => {
      page.removeEventListener("pointerdown", press, true);
      page.removeEventListener("pointermove", move, true);
      page.documentElement.removeEventListener("pointerleave", leave);
      page.removeEventListener("click", click, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host]);
  useEffect(() => {
    const { style } = layer.current.ownerDocument.body;
    style.cursor = hot ? "pointer" : "";
    return () => { style.cursor = ""; };
  }, [hot]);
  const [section] = editing.split("/");
  const layerOf = (opening) => <div key={String(opening)} ref={opening ? openingLayer : layer} className={`${s.layer} ${opening ? s.opening : ""}`} style={top ? { "--pencil-top": top } : undefined}>
    {sections.filter((one) => one.opening === opening).map(({ id, label, top: y, height, small, beside, left, right }) => <div key={id} className={`${s.section} ${section === id ? s.on : ""}`} style={{ top: y, height, ...(beside ? { left, right: right - 36 } : {}) }}>
      <button type="button" data-spot={id} className={`${s.pencil} ${small ? s.low : ""} ${beside ? s.beside : ""}`} aria-label={`Edit ${label}`} title={`Edit all of ${label}`} onClick={(event) => editSection(event, id)}><Pencil size={20} /></button>
    </div>)}
    {pieces.filter((one) => one.opening === opening).map((piece) => { const { key, id, label, picture, fixed, always, x, y, box } = piece; return <div key={key} className={[picture && s.picture, fixed && s.fixed, always && s.always, hot === key && s.hot, editing === id && s.editing].filter(Boolean).join(" ")}>
      <button type="button" data-piece={id} className={s.small} style={{ left: x, top: y }} aria-label={`Edit ${label}`} title={`Edit: ${label}`} onClick={() => editPiece(piece)}><Pencil size={14} /></button>
      <span className={s.box} style={box} aria-hidden="true" />
    </div>; })}
  </div>;
  return <>{layerOf(false)}{host ? createPortal(layerOf(true), host, "opening") : layerOf(true)}</>;
}
