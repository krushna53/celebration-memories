#!/usr/bin/env node
/**
 * Films how to make an event page: real wizard steps at phone size, shown on
 * a hand-held phone. Page-loading waits are cut out. Silent 1080×1920 MP4.
 *
 * Usage: DRAFT_TOKEN=<draft from /start> node event-page-reel.mjs event-page.reel.json
 * It fills in made-up details on that draft and never reaches sign-up or payment.
 * Needs assets/hand-base.png (a phone photo with a solid green screen).
 */
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASE = path.join(__dirname, "assets", "hand-base.png");

// ------------------------------------------------------------------ layout

const W = 1080;
const H = 1920;
/** Extra canvas round the frame so the handheld sway never shows an edge. */
const PAD = 60;
const CW = W + 2 * PAD;
const CH = H + 2 * PAD;
const VIEW = { width: 390, height: 844 };
/** The page is captured at 2× — this is the width everything on the screen is built at. */
const SCREEN_W = VIEW.width * 2;
const STATUS_H = 52;
const URLBAR_H = 88;
const FPS = 30;

const BRAND = { indigo: "#1E1B4B", violet: "#4F46E5", coral: "#FF6B57", cream: "#FDF6EC" };
const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;1,500&family=Poppins:wght@400;500;600&display=swap" rel="stylesheet">`;

// ------------------------------------------------------------------ helpers

function ffmpeg(args) {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Renders an HTML snippet to a transparent PNG of the given size. */
async function renderPng(browser, html, width, height, file) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<!doctype html><html><head>${FONTS}<style>html,body{margin:0;background:transparent}</style></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}

// ------------------------------------------------------------- base photo

/**
 * Finds the green screen in the base photo (already scaled to the canvas):
 * fits a straight line to each side from samples away from the rounded
 * corners and intersects them, so a tilted phone gets exact corners.
 * Returns the corners plus the screen's average green (the key colour).
 */
function detectScreen(png) {
  const raw = execFileSync("ffmpeg", ["-loglevel", "error", "-i", png, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 64 * 1024 * 1024 });
  const isGreen = (x, y) => {
    const i = (y * CW + x) * 3;
    const [r, g, b] = [raw[i], raw[i + 1], raw[i + 2]];
    return g > 140 && g > r * 1.6 && g > b * 1.6;
  };
  let minX = CW, maxX = 0, minY = CH, maxY = 0, n = 0, sr = 0, sg = 0, sb = 0;
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++)
      if (isGreen(x, y)) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        const i = (y * CW + x) * 3;
        sr += raw[i]; sg += raw[i + 1]; sb += raw[i + 2]; n++;
      }
  if (n < 10_000) throw new Error("no green screen found in the base photo");

  const scan = (from, to, test) => {
    for (let v = from; from <= to ? v <= to : v >= to; v += from <= to ? 1 : -1) if (test(v)) return v;
    throw new Error("green screen edge not found");
  };
  const xs = [0.3, 0.7].map((f) => Math.round(minX + f * (maxX - minX)));
  const ys = [0.3, 0.7].map((f) => Math.round(minY + f * (maxY - minY)));
  const top = xs.map((x) => [x, scan(minY, maxY, (y) => isGreen(x, y))]);
  const bottom = xs.map((x) => [x, scan(maxY, minY, (y) => isGreen(x, y))]);
  const left = ys.map((y) => [scan(minX, maxX, (x) => isGreen(x, y)), y]);
  const right = ys.map((y) => [scan(maxX, minX, (x) => isGreen(x, y)), y]);

  const intersect = ([[x1, y1], [x2, y2]], [[x3, y3], [x4, y4]]) => {
    const d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    const a = x1 * y2 - y1 * x2;
    const b = x3 * y4 - y3 * x4;
    return [(a * (x3 - x4) - (x1 - x2) * b) / d, (a * (y3 - y4) - (y1 - y2) * b) / d];
  };
  // Push each corner 8 px outward so the page runs under the bezel and no green edge survives the key.
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const grow = ([x, y]) => {
    const len = Math.hypot(x - cx, y - cy);
    return [x + ((x - cx) / len) * 8, y + ((y - cy) / len) * 8];
  };
  const hex = (v) => Math.round(v / n).toString(16).padStart(2, "0");
  return {
    tl: grow(intersect(top, left)),
    tr: grow(intersect(top, right)),
    bl: grow(intersect(bottom, left)),
    br: grow(intersect(bottom, right)),
    key: `0x${hex(sr)}${hex(sg)}${hex(sb)}`,
  };
}

// ------------------------------------------------------------- still layers

/** Status bar + in-app browser bar drawn at the top of the phone screen. */
const browserBarHtml = (host) => `
<div style="width:${SCREEN_W}px;font-family:Poppins,sans-serif;color:#fff">
  <div style="height:${STATUS_H}px;background:#111;display:flex;align-items:center;justify-content:space-between;padding:4px 52px 0;box-sizing:border-box;font-size:22px;font-weight:600">
    <span>9:41</span>
    <span style="letter-spacing:4px;font-size:18px">▂▄▆ ◔ ▭</span>
  </div>
  <div style="height:${URLBAR_H}px;background:#1c1c1e;display:flex;align-items:center;justify-content:space-between;padding:0 30px;box-sizing:border-box">
    <span style="font-size:34px;opacity:.9">✕</span>
    <span style="text-align:center;line-height:1.15">
      <span style="font-size:23px;font-weight:600">🔒 ${escapeHtml(host)}</span>
    </span>
    <span style="font-size:30px;opacity:.9">⋮</span>
  </div>
</div>`;

/** Soft warm glow that drifts across the frame — window light catching the lens. */
const lightHtml = () => `
<div style="width:900px;height:1400px;background:radial-gradient(ellipse 50% 50% at 50% 50%, rgba(255,214,150,.42), rgba(255,190,120,.12) 55%, transparent 75%)"></div>`;

/** Caption: white serif text over a soft top shade, like the reference Reels. */
const captionHtml = (text) => `
<div style="width:${W}px;height:420px;display:flex;align-items:flex-start;justify-content:center;padding:150px 90px 0;box-sizing:border-box;
  background:linear-gradient(to bottom, rgba(20,12,6,.45), rgba(20,12,6,.18) 60%, transparent)">
  <div style="color:#fff;font-family:'Playfair Display',serif;font-weight:600;font-size:56px;line-height:1.2;text-align:center;text-wrap:balance;
    text-shadow:0 2px 6px rgba(0,0,0,.55), 0 0 24px rgba(0,0,0,.35)">${escapeHtml(text)}</div>
</div>`;

const endCardHtml = ({ title = "Every moment deserves to be celebrated.", cta = "DM “WEDDING”", url = "everymoment.in" } = {}) => `
<div style="width:${W}px;height:${H}px;background:${BRAND.cream};display:flex;flex-direction:column;align-items:center;justify-content:center;
  text-align:center;padding:0 100px;box-sizing:border-box;font-family:Poppins,sans-serif;color:${BRAND.indigo}">
  <div style="font-family:'Playfair Display',serif;font-size:58px;font-weight:600;letter-spacing:.5px">EveryMoment</div>
  <div style="width:90px;height:3px;background:${BRAND.coral};margin:34px 0 44px"></div>
  <div style="font-family:'Playfair Display',serif;font-style:italic;font-weight:500;font-size:64px;line-height:1.2">${escapeHtml(title)}</div>
  <div style="margin-top:70px;background:${BRAND.coral};color:#fff;font-weight:600;font-size:44px;padding:22px 54px;border-radius:999px">${escapeHtml(cta)}</div>
  <div style="margin-top:34px;font-size:36px;font-weight:500;color:${BRAND.violet}">${escapeHtml(url)}</div>
</div>`;

// --------------------------------------------------------------- recording

/** Hides the page's own floating buttons (music, chat, "Edit this design") so only the invitation shows. */
const HIDE_FLOATING = () => {
  setInterval(() => {
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.position !== "fixed" && cs.position !== "sticky") continue;
      const r = el.getBoundingClientRect();
      // A guided tour's card and spotlight are part of what the reel shows.
      if (el.closest("[role=presentation], [role=dialog]")) continue;
      if (r.top > window.innerHeight * 0.55 && r.height < window.innerHeight * 0.5) el.style.visibility = "hidden";
    }
  }, 250);
};

async function showTap(page, x, y) {
  await page.evaluate(([x, y]) => {
    const d = document.createElement("div");
    d.style.cssText = `position:fixed;left:${x - 28}px;top:${y - 28}px;width:56px;height:56px;border-radius:50%;
      background:rgba(255,255,255,.55);box-shadow:0 0 0 2px rgba(255,255,255,.8);z-index:2147483647;pointer-events:none;
      transition:transform .6s ease-out,opacity .6s ease-out`;
    document.body.appendChild(d);
    requestAnimationFrame(() => { d.style.transform = "scale(1.8)"; d.style.opacity = "0"; });
    setTimeout(() => d.remove(), 700);
  }, [x, y]);
}

async function smoothScroll(page, targetY, ms) {
  await page.evaluate(
    ([to, ms]) =>
      new Promise((resolve) => {
        const from = window.scrollY;
        const start = performance.now();
        const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
        const step = (now) => {
          const t = Math.min(1, (now - start) / ms);
          window.scrollTo({ top: from + (to - from) * ease(t), behavior: "instant" }); // the site sets scroll-behavior: smooth
          if (t < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      }),
    [targetY, ms],
  );
}

/**
 * Plays the shot list and captures it with Chrome's screencast (Playwright's
 * recordVideo drops the 2× retina scale and leaves the page in one corner).
 * Returns an ffmpeg concat list of the frames, the reel's length and caption times.
 */
async function recordSteps(browser, spec, workDir) {
  const context = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0",
  });
  const page = await context.newPage();
  // Answer the cookie question (Decline) and close the help banner before filming.
  await page.goto(spec.url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(3500);
  for (const name of ["Decline", "Dismiss"]) await page.getByRole("button", { name, exact: true }).first().click({ timeout: 4000 }).catch(() => console.warn("not shown:", name));
  await page.addInitScript(HIDE_FLOATING);
  await page.goto(spec.url, { waitUntil: "networkidle", timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(800);

  // Frames only arrive when the page repaints, each stamped with wall-clock seconds.
  const frames = [];
  const cdp = await context.newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = path.join(workDir, `frame-${String(frames.length).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(data, "base64"));
    frames.push({ file, ts: metadata.timestamp ?? Date.now() / 1000 });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: SCREEN_W, maxHeight: VIEW.height * 2, everyNthFrame: 1 });
  // Nudge a repaint so there's a first frame even on a static page.
  await page.evaluate(() => window.scrollBy(0, 1));
  await page.evaluate(() => window.scrollBy(0, -1));
  await page.waitForTimeout(300);

  const t0 = Date.now();
  const captions = [];
  // Waiting for a page to load isn't filmed: these stretches are left out.
  const cuts = [];
  const cutTotal = () => cuts.reduce((n, [a, b]) => n + (b - a), 0);
  const cutWhile = async (work) => {
    const a = Date.now() / 1000;
    await work();
    cuts.push([a, Date.now() / 1000]);
  };
  for (const step of spec.steps) {
    const at = (Date.now() - t0) / 1000 - cutTotal();
    if ("caption" in step) {
      const open = captions.at(-1);
      if (open && open.end === null) open.end = at;
      if (step.caption) captions.push({ text: step.caption, start: at, end: null });
    }
    if (step.clear) await cutWhile(async () => {
      for (const label of step.clear) await page.locator("label").filter({ hasText: new RegExp("^" + label, "i") }).first().locator("xpath=..").locator("input").first().fill("");
      await page.waitForTimeout(500);
    });
    if (step.showTap) {
      const el = page.locator(step.showTap).first();
      await el.scrollIntoViewIfNeeded().catch(() => {});
      const box = await el.boundingBox();
      if (box) await showTap(page, box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(500);
    }
    if (step.goto) await cutWhile(async () => {
      await page.goto(step.goto, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForTimeout(step.settle ?? 3500);
    });
    if (step.field) {
      const input = page.locator("label").filter({ hasText: new RegExp("^" + step.field.label, "i") }).first().locator("xpath=..").locator("input").nth(step.field.nth ?? 0);
      const y = await input.evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 615); // below the form's sticky live preview
      await smoothScroll(page, y, 450);
      const box = await input.boundingBox();
      await showTap(page, box.x + 60, box.y + box.height / 2);
      if (step.field.fill) await input.fill(step.field.fill);
      else { await input.click(); await input.press("Meta+A"); await page.keyboard.type(step.field.text, { delay: step.field.delay ?? 40 }); }
    }
    if (step.tapSelector) {
      const target = page.locator(step.tapSelector).first();
      await target.waitFor({ timeout: 15000 });
      // Scroll it to mid-screen only when it isn't comfortably in view, then let the page settle before measuring.
      const top = await target.evaluate((el) => el.getBoundingClientRect().top);
      if (top < 130 || top > 480) await smoothScroll(page, (await page.evaluate(() => window.scrollY)) + top - 330, 900);
      await page.waitForTimeout(300);
      const box = await target.boundingBox();
      if (box) {
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await showTap(page, x, y);
        const was = page.url();
        await target.click({ timeout: 15000 });
        if (step.leaves) {
          await page.waitForTimeout(450);
          console.log("clicked", step.tapSelector, "on", await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + ":" + (e.textContent || "").slice(0, 40) : null; }, [x, y]), "y", Math.round(y), "invalid:", await page.evaluate(() => [...document.querySelectorAll("form :invalid")].map((e) => e.type + "=" + e.value).join(",")));
          await cutWhile(async () => {
            await page.waitForURL((u) => u.href !== was, { timeout: 25_000, waitUntil: "commit" }).catch(async (e) => { await page.screenshot({ path: "fail.png" }); throw e; });
            await page.waitForTimeout(step.settle ?? 2500);
          });
        }
      } else throw new Error(`tapSelector not found: ${step.tapSelector}`);
    }
    if (step.type) {
      const field = page.locator("label").filter({ hasText: step.type.label }).first().locator("input, textarea").first();
      await field.scrollIntoViewIfNeeded().catch(() => {});
      const box = await field.boundingBox();
      if (box) {
        await showTap(page, box.x + box.width / 2, box.y + box.height / 2);
        await field.click();
        await field.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
        await page.keyboard.type(step.type.text, { delay: step.type.delay ?? 85 });
      } else console.warn(`type field not found: ${step.type.label}`);
    }
    if (step.tap) {
      const [x, y] = step.tap;
      await showTap(page, x, y);
      await page.mouse.click(x, y);
    }
    if (step.tapText) {
      const box = await page.getByText(step.tapText, { exact: false }).first().boundingBox();
      if (box) {
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await showTap(page, x, y);
        await page.mouse.click(x, y);
      } else console.warn(`tapText not found: ${step.tapText}`);
    }
    if (step.scrollTo) {
      if (step.scrollTo === "#__pick") await page.evaluate(() => {
        const btns = [...document.querySelectorAll("button")].filter((b) => /Use this template|Selected/.test(b.textContent));
        for (const b of btns) { let c = b; while (c.parentElement && c.parentElement.querySelectorAll("button").length <= 4 && !/Golden Confetti/.test(c.textContent)) c = c.parentElement; if (/Golden Confetti/.test(c.textContent)) { c.id = "__pick"; break; } }
      });
      const y = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return el ? el.getBoundingClientRect().top + window.scrollY - 60 : null;
      }, step.scrollTo);
      if (y === null) console.warn(`scrollTo not found: ${step.scrollTo}`);
      else await smoothScroll(page, y, step.ms ?? 1600);
    }
    if (step.scrollBy) {
      const y = await page.evaluate(() => window.scrollY);
      await smoothScroll(page, y + step.scrollBy, step.ms ?? 1400);
    }
    await page.waitForTimeout(step.wait ?? 1000);
  }
  const wall = (Date.now() - t0) / 1000;
  const duration = wall - cutTotal();
  const open = captions.at(-1);
  if (open && open.end === null) open.end = duration;
  await cdp.send("Page.stopScreencast");
  await context.close();
  if (!frames.length) throw new Error("screencast captured no frames");

  // Concat list: each frame lasts until the next one, clipped to the reel's [t0, t0 + duration] window.
  const begin = t0 / 1000;
  const finish = begin + wall;
  const lines = ["ffconcat version 1.0"];
  for (const [i, f] of frames.entries()) {
    const from = Math.max(f.ts, begin);
    const to = Math.min(frames[i + 1]?.ts ?? finish, finish);
    if (to <= from) continue;
    const kept = to - from - cuts.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);
    if (kept <= 0.0005) continue;
    lines.push(`file '${f.file}'`, `duration ${kept.toFixed(4)}`);
  }
  lines.push(`file '${frames.at(-1).file}'`); // concat ignores the last entry's duration
  const list = path.join(workDir, "frames.ffconcat");
  writeFileSync(list, lines.join("\n"));
  return { list, duration, captions };
}

// ---------------------------------------------------------------- compose

async function main() {
  const specPath = process.argv[2];
  if (!specPath || !existsSync(specPath)) {
    console.error("Usage: node reel.mjs <spec.json> [--keep]");
    process.exit(1);
  }
  const keep = process.argv.includes("--keep");
  // The wizard's draft link is private, so it's passed in rather than saved in the shot list.
  const spec = JSON.parse(readFileSync(specPath, "utf8").replaceAll("DRAFT_TOKEN", process.env.DRAFT_TOKEN ?? "DRAFT_TOKEN"));
  const specDir = path.dirname(path.resolve(specPath));
  const output = spec.output ? path.resolve(specDir, spec.output) : path.resolve(specPath).replace(/\.json$/, ".mp4");
  const basePhoto = spec.base ? path.resolve(specDir, spec.base) : DEFAULT_BASE;
  const workDir = path.join(__dirname, "output", "reel-work", path.basename(output, ".mp4"));
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });
  mkdirSync(path.dirname(output), { recursive: true });

  // Cover-scale the base photo onto the oversized canvas, then find its screen.
  const base = path.join(workDir, "base.png");
  ffmpeg(["-i", basePhoto, "-vf", `scale=${CW}:${CH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${CW}:${CH}`, base]);
  const screen = detectScreen(base);
  // The screen's aspect decides how much of the page shows under the browser bar.
  const screenAspect =
    (Math.hypot(screen.tr[0] - screen.tl[0], screen.tr[1] - screen.tl[1]) + Math.hypot(screen.br[0] - screen.bl[0], screen.br[1] - screen.bl[1])) /
    (Math.hypot(screen.bl[0] - screen.tl[0], screen.bl[1] - screen.tl[1]) + Math.hypot(screen.br[0] - screen.tr[0], screen.br[1] - screen.tr[1]));
  const barH = STATUS_H + URLBAR_H;
  const pageH = Math.min(VIEW.height * 2, Math.round(SCREEN_W / screenAspect) - barH) & ~1;

  const browser = await chromium.launch();
  try {
    console.log(`Recording ${spec.url} …`);
    const rec = await recordSteps(browser, spec, workDir);

    console.log("Rendering layers …");
    const bar = path.join(workDir, "bar.png");
    const light = path.join(workDir, "light.png");
    const end = path.join(workDir, "end.png");
    await renderPng(browser, browserBarHtml(new URL(spec.url).host), SCREEN_W, barH, bar);
    await renderPng(browser, lightHtml(), 900, 1400, light);
    await renderPng(browser, endCardHtml(spec.endCard), W, H, end);
    const captionPngs = [];
    for (const [i, c] of rec.captions.entries()) {
      const file = path.join(workDir, `caption-${i}.png`);
      await renderPng(browser, captionHtml(c.text), W, 420, file);
      captionPngs.push(file);
    }

    console.log("Compositing …");
    const END_SECS = 2.6;
    const total = rec.duration + END_SECS;
    const { tl, tr, bl, br, key } = screen;
    const corners = [tl, tr, bl, br].flatMap(([x, y], i) => [`x${i}=${x.toFixed(1)}`, `y${i}=${y.toFixed(1)}`]).join(":");
    const inputs = [
      "-loop", "1", "-i", base,
      "-f", "concat", "-safe", "0", "-i", rec.list,
      "-loop", "1", "-i", bar,
      "-loop", "1", "-i", light,
    ];
    const filters = [
      // Screen: browser bar over the page (frozen on its last frame under the end card), warped onto the green screen.
      `[1:v]fps=${FPS},scale=${SCREEN_W}:-2:flags=lanczos,crop=${SCREEN_W}:${pageH}:0:0,setsar=1,format=rgba,tpad=stop_mode=clone:stop_duration=${END_SECS + 1}[page]`,
      `[2:v]format=rgba[bar]`,
      `[bar][page]vstack=shortest=1,scale=${CW}:${CH},setsar=1,perspective=${corners}:sense=destination:interpolation=cubic[warp]`,
      // Hands + room: key out the green so the screen shows through.
      `[0:v]format=yuva444p,chromakey=color=${key}:similarity=0.22:blend=0.06,format=rgba,despill=type=green:mix=0.6:expand=0.2,trim=duration=${total.toFixed(2)}[hands]`,
      `[warp][hands]overlay=0:0:shortest=0[s1]`,
      // Slow warm light drifting left to right.
      `[s1][3:v]overlay=x='-700+${((CW + 400) / total).toFixed(1)}*t':y=60:format=auto[s2]`,
      // Handheld sway: a slow tilt + drift, then crop back to 1080×1920.
      `[s2]rotate='0.010*sin(2*PI*t/5.3)+0.004*sin(2*PI*t/1.9)':c=black,crop=${W}:${H}:x='${PAD}+9*sin(2*PI*t/4.1)':y='${PAD}+11*sin(2*PI*t/6.7)'[sway]`,
    ];
    let last = "sway";
    let idx = 4;
    for (const [i, c] of rec.captions.entries()) {
      inputs.push("-loop", "1", "-t", (c.end + 0.5).toFixed(2), "-i", captionPngs[i]);
      const fadeOut = Math.max(c.start, c.end - 0.3);
      filters.push(
        `[${idx}:v]format=rgba,fade=t=in:st=${c.start.toFixed(2)}:d=0.3:alpha=1,fade=t=out:st=${fadeOut.toFixed(2)}:d=0.3:alpha=1[c${i}]`,
        `[${last}][c${i}]overlay=0:0:enable='between(t,${c.start.toFixed(2)},${c.end.toFixed(2)})'[v${i}]`,
      );
      last = `v${i}`;
      idx++;
    }
    inputs.push("-loop", "1", "-t", total.toFixed(2), "-i", end);
    filters.push(
      `[${idx}:v]format=rgba,fade=t=in:st=${rec.duration.toFixed(2)}:d=0.5:alpha=1[endc]`,
      `[${last}][endc]overlay=0:0:enable='gte(t,${rec.duration.toFixed(2)})',format=yuv420p[out]`,
    );
    ffmpeg([
      ...inputs,
      "-filter_complex", filters.join(";"),
      "-map", "[out]",
      "-t", total.toFixed(2),
      "-r", String(FPS),
      "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-profile:v", "high",
      "-movflags", "+faststart",
      output,
    ]);
    console.log(`Saved ${path.relative(process.cwd(), output)} (${total.toFixed(1)} s, ${(statSync(output).size / 1e6).toFixed(1)} MB)`);
  } finally {
    await browser.close();
    if (!keep) rmSync(workDir, { recursive: true, force: true });
    else console.log(`Kept intermediates in ${workDir}: ${readdirSync(workDir).filter((f) => !f.startsWith("frame-")).join(", ")}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
