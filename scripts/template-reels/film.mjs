/**
 * Films the real design page. Time inside the page is ours: timers, CSS animations and videos only move when
 * step() says so, so every frame is exact however long a screenshot takes. The page is only read, never saved to.
 */
import { chromium } from "playwright";
import { sectionKind } from "../../lib/template-reels/storyboard.ts";

export const LAYOUTS = {
  laptop: { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
/** What opens an invitation, and what must not be pressed while looking for it. */
const OPENERS = /open|untie|break the seal|\btap\b/i;
const NOT_OPENERS = /skip|music|sound|\bmap|directions|address|date|copy|menu|share|cookie|decline|accept/i;
const MAX_OPENING = 24;
const COVER_SETTLE = 2600;

/** System Chrome plays the designs' MP4 openings; the Chromium that Playwright downloads can't. */
export const launch = () => chromium.launch({ channel: process.env.REEL_BROWSER || "chrome" });

/** Runs in every frame before the page's own scripts: videos wait for our clock, and never make a sound. */
function holdVideos() {
  const wanted = new WeakSet();
  const proto = HTMLMediaElement.prototype;
  const paused = Object.getOwnPropertyDescriptor(proto, "paused");
  proto.play = function () {
    if (!wanted.has(this)) { wanted.add(this); queueMicrotask(() => { this.dispatchEvent(new Event("play")); this.dispatchEvent(new Event("playing")); }); }
    return Promise.resolve();
  };
  proto.pause = function () { if (wanted.delete(this)) this.dispatchEvent(new Event("pause")); };
  Object.defineProperty(proto, "paused", { configurable: true, get() { return !wanted.has(this) && paused.get.call(this); } });
  const clocks = new WeakMap();
  window.__reelStep = async (ms) => {
    for (const animation of document.getAnimations()) {
      if (animation.timeline !== document.timeline || animation.playState === "finished" || animation.playState === "idle") continue;
      const end = animation.effect?.getComputedTiming().endTime ?? Infinity;
      const at = clocks.has(animation) ? clocks.get(animation) + ms * (animation.playbackRate || 1) : 0;
      if (animation.playState === "running") animation.pause();
      clocks.set(animation, at);
      if (at >= end) animation.finish(); else animation.currentTime = at;
    }
    await Promise.all([...document.querySelectorAll("video")].map(async (video) => {
      if (video.autoplay && !video.dataset.reelSeen) { video.dataset.reelSeen = "1"; void video.play(); }
      if (!wanted.has(video) || !(video.duration > 0)) return;
      let next = video.currentTime + ms / 1000;
      if (next >= video.duration - 0.02) {
        if (!video.loop) { wanted.delete(video); video.dispatchEvent(new Event("ended")); return; }
        next = 0;
      }
      const seeked = new Promise((resolve) => video.addEventListener("seeked", resolve, { once: true }));
      video.currentTime = next;
      await seeked;
    }));
  };
}

export class DesignPage {
  /** Opens the page and gets it to its sealed cover, with everything loaded. */
  static async open(browser, url, layout, height = LAYOUTS[layout].viewport.height) {
    const context = await browser.newContext({ ...LAYOUTS[layout], viewport: { ...LAYOUTS[layout].viewport, height }, reducedMotion: "no-preference", locale: "en-IN", timezoneId: "Asia/Kolkata" });
    try {
      await context.clock.install();
      await context.addInitScript(holdVideos);
      const page = await context.newPage();
      for (let attempt = 1; ; attempt++) {
        try {
          const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
          if (!response?.ok()) throw new Error(`The design page answered ${response?.status()}.`);
          break;
        } catch (error) { if (attempt === 3) throw error; }
      }
      await page.waitForLoadState("load", { timeout: 20_000 }).catch(() => {});
      const self = new DesignPage(context, page, layout);
      // The server sends the open page first and the browser adds the opening: on a slow load, wait for it.
      for (const until = Date.now() + 15_000; Date.now() < until; await new Promise((done) => setTimeout(done, 250))) {
        // The regional designs draw the whole invitation in a full-screen frame.
        self.site = page.frames().find((frame) => frame !== page.mainFrame() && frame.url() === "about:srcdoc") ?? page.mainFrame();
        if (await self.opener().catch(() => null) || await self.covered().catch(() => false)) break;
        await self.step(50);
      }
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await self.step(300);
      // Refuse optional cookies, as a private visitor would; the bar isn't part of the design.
      await page.evaluate(() => [...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Decline")?.click());
      await self.site.evaluate(async () => {
        for (const image of document.images) image.loading = "eager";
        await document.fonts.ready;
        await Promise.all([...document.images].filter((image) => image.src).map((image) => image.decode().catch(() => {})));
      });
      // Covers draw themselves in: let the seal or envelope arrive before anyone looks.
      await self.step(COVER_SETTLE);
      return self;
    } catch (error) { await context.close(); throw error; }
  }

  constructor(context, page, layout) { Object.assign(this, { context, page, layout, site: null, scroller: null }); }
  close() { return this.context.close(); }

  /** Moves the page's time on. */
  async step(ms) {
    for (let left = ms; left > 0; left -= 50) {
      const slice = Math.min(50, left);
      await this.page.clock.runFor(Math.round(slice));
      await Promise.all([...new Set([this.page.mainFrame(), this.site])].filter(Boolean).map((frame) => frame.evaluate((value) => window.__reelStep?.(value), slice)));
    }
  }

  shot(options = {}) { return this.page.screenshot({ type: "jpeg", quality: 90, ...options }); }

  /** A button a guest could press right now to open the invitation, or null. */
  opener() {
    return this.site.evaluate(([yes, no]) => {
      const [open, other] = [new RegExp(yes, "i"), new RegExp(no, "i")];
      const candidates = [...document.querySelectorAll("button,[role=button]")].flatMap((element) => {
        const name = `${element.ariaLabel ?? ""} ${element.textContent}`.trim();
        const box = element.getBoundingClientRect();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        const hit = document.elementFromPoint(x, y);
        if (!open.test(name) || other.test(name) || element.disabled || box.width < 8 || !(hit && (element.contains(hit) || hit.contains(element)))) return [];
        return [{ x, y, name: name.slice(0, 60), area: box.width * box.height }];
      });
      return candidates.sort((a, b) => b.area - a.area)[0] ?? null;
    }, [OPENERS.source, NOT_OPENERS.source]);
  }

  /** Still on the opening: a dialog, or a "skip intro" that can be pressed. */
  covered() {
    return this.site.evaluate(() => Boolean(document.querySelector("dialog[open]")) || [...document.querySelectorAll("button,a")].some((element) => {
      if (!/skip/i.test(element.textContent)) return false;
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return hit !== null && element.contains(hit);
    }));
  }

  /** Presses `tap` where it is on screen. Real touch, so the page behaves as it does for a guest. */
  async press({ x, y }) {
    if (this.layout === "phone") await this.page.touchscreen.tap(x, y); else await this.page.mouse.click(x, y);
  }

  /** Whether the couple's names can be read right now: on screen, opaque and in focus. */
  namesShown(names) {
    return this.site.evaluate((wanted) => wanted.every((name) => [...document.querySelectorAll("body *")].some((element) => {
      const holds = (one) => one.textContent.toLowerCase().includes(name);
      if (!holds(element) || element.closest("dialog,script,style,[aria-hidden=true]") || [...element.children].some(holds)) return false;
      const box = element.getBoundingClientRect();
      if (box.height < 12 || box.width < 12 || box.bottom < 0 || box.top > innerHeight) return false;
      // Names animated letter by letter: every letter has to be there.
      return [element, ...element.querySelectorAll("*")].every((part) => {
        let shown = 1;
        for (let at = part; at; at = at.parentElement) {
          const style = getComputedStyle(at);
          if (style.visibility === "hidden" || style.display === "none" || /blur\((?!0px)/.test(style.filter)) return false;
          shown *= Number(style.opacity);
        }
        return shown > 0.95;
      });
    })), names.map((name) => name.toLowerCase()));
  }

  /**
   * Opens the invitation the way a guest does and returns what was pressed when, so filming can repeat it exactly.
   * `end` is when the couple's names can be read on the page behind.
   */
  async openInvitation(names) {
    const taps = [];
    let at = 0, clear = 0, last = "";
    while (at < MAX_OPENING * 1000) {
      const tap = await this.opener();
      if (tap && (!last || at - taps.at(-1).at >= (tap.name === last ? 3000 : 1250))) { taps.push({ ...tap, at }); last = tap.name; await this.press(tap); clear = 0; }
      else if (!tap && !(await this.covered())) { if ((clear += 1) >= 3 && (await this.namesShown(names))) return { taps, end: at }; } else clear = 0;
      await this.step(250);
      at += 250;
    }
    throw new Error(clear >= 3 ? `The invitation opened, but "${names.join('" and "')}" can't be read on it.` : "The invitation did not open by itself. Its opening needs checking by hand.");
  }

  /** Finds what scrolls, and the sections worth showing. */
  async sections() {
    this.scroller = await this.site.evaluateHandle(() => [document.scrollingElement, ...document.querySelectorAll("main,div")]
      .filter((element) => element && element.scrollHeight > element.clientHeight + 200 && (element === document.scrollingElement || /auto|scroll/.test(getComputedStyle(element).overflowY)))
      .sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? document.scrollingElement);
    const found = await this.site.evaluate(() => [...document.querySelectorAll("section")].filter((section) => section.offsetHeight > 150 && !section.parentElement.closest("section")).map((section, index) => {
      section.dataset.reel = section.id || `part-${index}`;
      return { id: section.dataset.reel, label: (section.querySelector("h2,h3,h1")?.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 60) };
    }));
    return found.flatMap((section) => { const kind = sectionKind(section.id, section.label); return kind ? [{ ...section, kind }] : []; });
  }

  /** The wheel event is what stops a design's own slow scroll, as a guest's hand would. */
  scrollTo(y) { return this.scroller.evaluate((element, top) => { window.dispatchEvent(new WheelEvent("wheel")); element.scrollTo({ top, behavior: "instant" }); }, y); }

  /** Where to scroll so a section's heading sits near the top, and how far it can drift from there. */
  async place(id) {
    return this.scroller.evaluate((element, wanted) => {
      const section = document.querySelector(`[data-reel="${CSS.escape(wanted)}"]`);
      const heading = section.querySelector("h2,h3,h1") ?? section;
      const base = element === document.scrollingElement ? 0 : element.getBoundingClientRect().top;
      const view = element.clientHeight;
      const top = section.getBoundingClientRect().top - base + element.scrollTop;
      const title = heading.getBoundingClientRect().top - base + element.scrollTop;
      const limit = element.scrollHeight - view;
      const y = section.offsetHeight < view * 0.9 ? top - (view - section.offsetHeight) / 2 : Math.max(top, title - view * 0.16);
      const start = Math.max(0, Math.min(limit, y));
      return { y: start, drift: Math.max(0, Math.min(limit - start, top + section.offsetHeight - view - start, view * 0.3)) };
    }, id);
  }

  /** Everything a guest can read on the page, for checking names and dates. */
  words() { return this.site.evaluate(() => `${document.title} ${document.body.innerText}`.replace(/\s+/g, " ")); }
}

/** One look at both layouts: the sections they share, a picture of each, how the opening plays, and the words. */
export async function surveyDesign(browser, url, names) {
  const [desktop, mobile] = await Promise.all(["laptop", "phone"].map(async (layout) => {
    const design = await DesignPage.open(browser, url, layout);
    try {
      const cover = await design.shot();
      const opening = await design.openInvitation(names);
      const sections = await design.sections();
      await design.step(500);
      // Some designs scroll on by themselves after opening.
      await design.scrollTo(0);
      const shots = [{ id: "hero", label: "Opening page", image: await design.shot() }];
      for (const section of sections) {
        await design.scrollTo((await design.place(section.id)).y);
        await design.step(1600);
        shots.push({ id: section.id, label: section.label || section.kind, image: await design.shot() });
      }
      return { cover, opening, sections, shots, words: await design.words() };
    } finally { await design.close(); }
  }));
  const shared = desktop.sections.filter((section) => mobile.sections.some((other) => other.id === section.id));
  return { desktop, mobile, sections: shared };
}

/**
 * Films the page for one reel: a picture of the screen for every video frame, up to the end card.
 * Returns the frame files plus where taps landed, for the pointer drawn on top.
 */
export async function filmScreen(browser, url, { layout, height, names, parts, fps, save }) {
  // A first look on the same size of screen: how long the opening takes, so it can fit its scene.
  const rehearsal = await DesignPage.open(browser, url, layout, height);
  let opening;
  try { opening = await rehearsal.openInvitation(names); } finally { await rehearsal.close(); }
  const design = await DesignPage.open(browser, url, layout, height);
  try {
    const reveal = parts.find((part) => part.scene === "reveal"), end = parts.find((part) => part.scene === "end");
    const beats = parts.filter((part) => part.section);
    const tapAt = reveal.from + 0.35;
    // Openings longer than their scene play faster, with a moment left to read the names.
    const speed = Math.max(1, opening.end / 1000 / Math.max(1.5, reveal.to - tapAt - 1.1));
    const taps = opening.taps.map((tap) => ({ x: tap.x, y: tap.y, at: tapAt + tap.at / 1000 / speed }));
    const frames = Math.round(end.from * fps);
    let done = 0, places = null, before = 0, readable = null;
    const MOVE = 0.75;
    const ease = (v) => (v < 0.5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2);
    for (let frame = 0; frame < frames; frame++) {
      const at = frame / fps;
      while (done < taps.length && taps[done].at <= at) await design.press(opening.taps[done++]);
      if (!places && at >= reveal.to - 0.5) {
        readable = await design.namesShown(names);
        const sections = new Set((await design.sections()).map((section) => section.id));
        places = [];
        for (const beat of beats) {
          if (!sections.has(beat.section)) throw new Error(`The section "${beat.section}" is no longer on this design.`);
          // A glance, too short to notice, starts each section's entrance, so no one scrolls onto an empty page.
          const { y, drift } = await design.place(beat.section);
          for (const top of [y, y + drift]) { await design.scrollTo(top); await design.shot({ quality: 20 }); await design.step(17); }
        }
        await design.scrollTo(0);
        for (const beat of beats) places.push(await design.place(beat.section));
      }
      if (!design.scroller && at > tapAt + opening.end / 1000 / speed) await design.sections();
      const beat = beats.findIndex((part) => at >= part.from && at < part.to);
      if (beat >= 0 && places) {
        const { from, to } = beats[beat], start = beat ? places[beat - 1].y + places[beat - 1].drift : before;
        const y = at < from + MOVE ? start + (places[beat].y - start) * ease((at - from) / MOVE) : places[beat].y + (places[beat].drift * (at - from - MOVE)) / (to - from - MOVE);
        await design.scrollTo(y);
      } else if (design.scroller) await design.scrollTo(0);
      await save(frame, await design.shot());
      await design.step((1000 / fps) * (at >= tapAt && at < reveal.to ? speed : 1));
    }
    return { frames, taps, speed, readable, words: await design.words() };
  } finally { await design.close(); }
}
