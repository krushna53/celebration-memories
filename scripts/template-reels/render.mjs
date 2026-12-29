/** Makes one reel: films the real page, lays it on the device's screen, adds words, sound, cover and checks. */
import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COVER_SECONDS, reelTimeline } from "../../lib/template-reels/storyboard.ts";
import { sceneClip } from "./clips.mjs";
import { filmScreen, LAYOUTS } from "./film.mjs";
import { dataUri, ffmpeg, H, homography, preparePlate, screenRatio, W } from "./plates.mjs";
import { checkReel } from "./quality.mjs";
import { lengthOf, mix, speak } from "./sound.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const FPS = 30;
/** Browser pages drawing frames at once. */
const PAINTERS = 4;
const CHROME = 38;
/** How close the camera stands: whole room, device, screen. The phone photos are taken from different distances. */
const ZOOM = { desk: [1.03, 1.4, 1.62], hands: [1.03, 1.2, 1.3], friends: [1.05, 2.1, 3] };
const COLOR = { navy: "#1E1B4B", cream: "#FDF6EC", coral: "#FF8A78" };
/** Instagram covers the top and bottom of a reel with its own buttons; words stay between these lines. */
export const SAFE = { top: 220, bottom: 1500, left: 60, right: 960 };

const esc = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const font = (family, weight, file) => `@font-face{font-family:${family};font-weight:${weight};src:url(${dataUri(path.join(ROOT, "lib/font-files", file), "font/woff2")})}`;
const FONTS = font("Playfair", 600, "playfair-display-600.woff2") + font("Poppins", 500, "poppins-500.woff2") + font("Poppins", 600, "poppins-600.woff2");
const LOGO = dataUri(path.join(ROOT, "public/brand/everymoment-logo-icon.svg"), "image/svg+xml");
const brand = (size) => `<div class="brand" style="font-size:${size}px"><img src="${LOGO}" style="height:${size * 1.2}px">EveryMoment</div>`;

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const ease = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const mixTo = (a, b, v) => a + (b - a) * v;

/** The camera at a moment: scale and shift, never showing past the photo's edge. */
export function cameraAt(at, { parts, plate, move, centre }) {
  const [wide, mid, close] = ZOOM[plate], reveal = parts.find((part) => part.scene === "reveal"), end = parts.find((part) => part.scene === "end"), show = parts.find((part) => part.scene === "showcase");
  const last = move === "drift" ? mixTo(mid, close, 0.45) : close;
  let zoom = mixTo(wide, mixTo(wide, mid, 0.25), ease(at / reveal.from));
  if (at >= reveal.from) zoom = mixTo(mixTo(wide, mid, 0.25), mid, ease((at - reveal.from) / (reveal.to - reveal.from)));
  if (at >= show.from) zoom = mixTo(mid, last, ease((at - show.from) / (move === "close" ? 1.1 : end.from - show.from)));
  if (at >= end.from) zoom = mixTo(last, last * 1.03, ease((at - end.from) / (end.to - end.from)));
  const pull = clamp((zoom - wide) / (mid - wide), 0, 1);
  // A held camera is never perfectly still.
  const swayX = Math.sin(at * 0.9) * (move === "drift" ? 14 : 5), swayY = Math.sin(at * 0.62 + 1) * 5;
  const x = mixTo(centre[0], W / 2, pull) - centre[0] * zoom + swayX, y = mixTo(centre[1], 1030, pull) - centre[1] * zoom + swayY;
  return { zoom, x: clamp(x, W - W * zoom, 0), y: clamp(y, H - H * zoom, 0) };
}

const stageHtml = ({ layout, screenW, screenH, siteW, siteH, scale, chrome, address, name, cta }) => `<!doctype html><style>${FONTS}
*{margin:0;box-sizing:border-box}body{width:${W}px;height:${H}px;overflow:hidden;background:#000;font-family:Poppins;color:${COLOR.cream}}
#rig,#rig>*{position:absolute;left:0;top:0;transform-origin:0 0}#rig{width:${W}px;height:${H}px}
#screen{width:${screenW}px;height:${screenH}px;overflow:hidden;background:#fff}#photo{width:${W}px;height:${H}px}
#bar{height:${chrome}px;background:#ecebea;border-bottom:1px solid #d6d4d0;display:${chrome ? "flex" : "none"};align-items:center;gap:7px;padding:0 14px}#bar i{width:11px;height:11px;border-radius:50%}
#bar span{flex:1;margin:0 60px;height:23px;border-radius:7px;background:#fff;color:#555;font-size:12px;display:flex;align-items:center;justify-content:center}
#site{position:absolute;left:0;top:${chrome}px;width:${siteW * scale}px;height:${siteH * scale}px}
#shine{position:absolute;inset:0;background:linear-gradient(115deg,rgba(255,255,255,.10),rgba(255,255,255,0) 36%,rgba(255,255,255,0) 72%,rgba(255,255,255,.05))}
#tap{position:absolute;width:${layout === "phone" ? 70 : 46}px;height:${layout === "phone" ? 70 : 46}px;margin:-${layout === "phone" ? 35 : 23}px;border-radius:50%;background:rgba(255,255,255,.55);box-shadow:0 0 0 2px rgba(255,255,255,.9),0 2px 14px rgba(0,0,0,.35);opacity:0}
#cursor{position:absolute;width:24px;opacity:0;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
#top{position:absolute;inset:0 0 auto;height:820px;background:linear-gradient(rgba(20,16,50,.78),rgba(20,16,50,.5) 55%,transparent)}
#hook,#line{position:absolute;left:${SAFE.left}px;width:${SAFE.right - SAFE.left}px;text-align:center;text-wrap:balance}
#hook{top:226px;font:600 70px/1.16 Playfair;text-shadow:0 3px 22px rgba(10,8,30,.6)}
#line{top:300px;display:flex;justify-content:center}#line span{font-weight:600;font-size:46px;line-height:1.28;background:rgba(30,27,75,.88);padding:20px 36px;border-radius:26px;text-wrap:balance}
#end{position:absolute;inset:0;background:rgba(30,27,75,.84);opacity:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 110px 260px}
.brand{display:flex;align-items:center;justify-content:center;gap:.28em;font-family:Playfair;font-weight:600}
#end h2{font:600 76px/1.16 Playfair;margin:70px 0 54px;text-wrap:balance}#end b{font-weight:600;font-size:46px;background:${COLOR.coral};color:${COLOR.navy};padding:20px 50px;border-radius:99px}#end p{margin-top:40px;font-size:34px;opacity:.85}
</style><div id="rig"><div id="screen"><div id="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span>${esc(address)}</span></div><img id="site"><div id="tap"></div>
<svg id="cursor" viewBox="0 0 30 44"><path d="M3 2 L3 34 L11 26.5 L16.5 39.5 L22 37 L16.5 24.5 L27 24.5 Z" fill="#000" stroke="#fff" stroke-width="2.4"/></svg><div id="shine"></div></div><img id="photo"></div>
<div id="top"></div><div id="hook"></div><div id="line"><span></span></div>
<div id="end">${brand(74)}<h2>${esc(cta)}</h2><b>everymoment.in</b><p>${esc(name)}</p></div>`;

/** Draws one frame from plain values. Runs in the stage page. */
async function paint(frame) {
  const $ = (id) => document.getElementById(id);
  await Promise.all([["site", frame.site], ["photo", frame.photo]].map(async ([id, src]) => { if (src && $(id).src !== src) { $(id).src = src; await $(id).decode(); } }));
  $("rig").style.transform = frame.camera; $("rig").style.filter = frame.end ? `blur(${frame.end * 9}px)` : "";
  $("screen").style.transform = frame.warp;
  for (const [id, mark] of [["tap", frame.tap], ["cursor", frame.cursor]]) { $(id).style.opacity = mark?.show ?? 0; if (mark) { $(id).style.left = `${mark.x}px`; $(id).style.top = `${mark.y}px`; if (id === "tap") $(id).style.transform = `scale(${mark.size})`; } }
  $("hook").textContent = frame.hook?.text ?? ""; $("hook").style.opacity = frame.hook?.show ?? 0; $("top").style.opacity = frame.hook?.show ?? 0;
  $("line").firstElementChild.textContent = frame.line?.text ?? ""; $("line").style.opacity = frame.line?.show ?? 0; $("line").style.transform = `translateY(${(1 - (frame.line?.show ?? 0)) * 12}px)`;
  // Wrapped words leave the box as wide as the line could have been: fit it to the words.
  const pill = $("line").firstElementChild;
  if (pill.textContent !== window.fitted) { pill.style.width = "auto"; const range = document.createRange(); range.selectNodeContents(pill); pill.style.width = `${Math.ceil(range.getBoundingClientRect().width) + 74}px`; window.fitted = pill.textContent; }
  $("end").style.opacity = frame.end;
  return [["hook", frame.hook?.show], ["line", frame.line?.show]].flatMap(([id, show]) => { if (!show) return []; const box = ($(id).firstElementChild ?? $(id)).getBoundingClientRect(); return [[box.left, box.top, box.right, box.bottom]]; });
}

const coverHtml = (title, name, images) => `<!doctype html><style>${FONTS}*{margin:0;box-sizing:border-box}body{width:${W}px;height:${H}px;background:${COLOR.navy};color:${COLOR.cream};overflow:hidden;font-family:Poppins}
header{position:absolute;top:290px;left:70px;right:70px;height:500px;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;text-align:center}.brand{display:flex;align-items:center;gap:.28em;font-family:Playfair;font-weight:600}
h1{font:600 ${title.length > 34 ? 74 : 92}px/1.12 Playfair;text-wrap:balance}p{font-weight:500;font-size:42px;color:${COLOR.coral}}
img.s{position:absolute;top:880px;width:380px;height:700px;object-fit:cover;object-position:top;border-radius:44px;border:9px solid ${COLOR.cream}}.l{left:100px}.r{right:100px}.m{left:340px!important;top:840px!important;width:400px!important;height:790px!important;z-index:2}</style>
<header>${brand(84)}<h1>${esc(title)}</h1><p>${esc(name)}</p></header>${images.map((image, index) => `<img class="s ${["m", "l", "r"][index]}" src="${image}">`).join("")}`;

const words = async (page, html) => { await page.setContent(html); await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].filter((image) => image.src).map((image) => image.decode())); }); };

/**
 * job: { board, name, names, url, survey, settings }. Returns the finished files, the checks and what it cost.
 * `spend(provider, key, usd)` is called before anything paid.
 */
export async function renderReel(browser, job, { workDir, cacheDir, spend, log = () => {} }) {
  const { board, survey } = job, layout = board.style;
  rmSync(workDir, { recursive: true, force: true });
  for (const dir of ["screen", "video"]) mkdirSync(path.join(workDir, dir), { recursive: true });
  const lines = board.scenes.flatMap((scene) => (scene.beats ? scene.beats.map((beat) => beat.line) : [scene.line]));
  const voices = await speak(lines, job.settings, path.join(cacheDir, "voice"), spend);
  const voiceSeconds = voices?.map(lengthOf);
  const { parts, tempo } = reelTimeline(board, voiceSeconds);

  // The still is always needed; an AI clip replaces it only for its own scene.
  const still = preparePlate(board.plate, path.join(workDir, "plate"));
  const sources = {};
  for (const scene of board.scenes.filter((one) => one.source === "ai")) {
    const part = parts.find((one) => one.scene === scene.id);
    const clip = await sceneClip({ board, scene, seconds: part.to - part.from, settings: job.settings, cacheDir: path.join(cacheDir, "clips"), spend });
    sources[scene.id] = preparePlate(board.plate, path.join(workDir, `plate-${scene.id}`), clip.file);
  }
  const ratio = screenRatio(still.corners[0]);
  const siteW = LAYOUTS[layout].viewport.width, chrome = layout === "laptop" ? CHROME : 0, screenW = layout === "laptop" ? 960 : siteW, scale = screenW / siteW;
  const screenH = Math.round(screenW * ratio), siteH = Math.round((screenH - chrome) / scale);
  const centre = [0, 1].map((axis) => still.corners[0].reduce((sum, corner) => sum + corner[axis], 0) / 4);

  log("filming the page");
  const screenFile = (frame) => path.join(workDir, "screen", `${frame}.jpg`);
  const film = await filmScreen(browser, job.url, { layout, height: siteH, names: job.names, parts, fps: FPS, save: (frame, image) => writeFileSync(screenFile(frame), image) });

  log("drawing the video");
  const total = Math.round((board.seconds - COVER_SECONDS) * FPS), boxes = [], stage = { layout, screenW, screenH, siteW, siteH, scale, chrome, address: job.url.replace(/^https?:\/\//, ""), name: job.name, cta: board.cta };
  const photos = new Map(), photo = (file) => { if (!photos.has(file)) photos.set(file, dataUri(file, "image/png")); return photos.get(file); };
  const at = (frame) => {
    const t = frame / FPS, part = parts.find((one) => t < one.to) ?? parts.at(-1), source = sources[part.scene] ?? still;
    const shot = Math.min(source.pictures.length - 1, Math.round((t - part.from) * FPS)), corners = source.corners[Math.min(shot, source.corners.length - 1)];
    const warp = homography(screenW, screenH, corners), camera = cameraAt(t, { parts, plate: board.plate, move: board.camera, centre });
    return { t, part, warp, camera, picture: source.pictures[shot], screen: Math.min(film.frames - 1, frame) };
  };
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  try {
    const next = { frame: 0 };
    await Promise.all(Array.from({ length: PAINTERS }, async () => {
      const page = await context.newPage();
      await words(page, stageHtml(stage));
      while (next.frame < total) {
        const frame = next.frame++, { t, part, warp, camera, picture, screen } = at(frame);
        // The voice starts just after its part does; the words are up for the whole part.
        const show = clamp(Math.min((t - part.from) / 0.22, (part.to - t) / 0.18), 0, 1);
        const tap = film.taps.map((one) => ({ ...one, since: t - one.at })).find((one) => one.since > -0.9 && one.since < 0.45);
        const spot = tap && { x: tap.x * scale, y: tap.y * scale + chrome };
        const values = {
          site: dataUri(screenFile(screen), "image/jpeg"), photo: photo(picture), warp: warp.css, camera: `translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})`,
          end: part.scene === "end" ? ease((t - part.from) / 0.45) : 0,
          hook: part.scene === "hook" ? { text: board.hook, show: frame === 0 ? 1 : clamp((part.to - t) / 0.2, 0, 1) } : null,
          line: part.scene === "reveal" || part.scene === "showcase" ? { text: part.line, show } : null,
          tap: spot && tap.since >= -0.08 ? { ...spot, size: 0.6 + Math.max(0, tap.since) * 1.6, show: 1 - ease(tap.since / 0.45) } : null,
          cursor: spot && layout === "laptop" ? { x: spot.x + ease(-tap.since / 0.8) * 180, y: spot.y + ease(-tap.since / 0.8) * 110, show: 1 } : null,
        };
        boxes.push(...(await page.evaluate(paint, values)));
        writeFileSync(path.join(workDir, "video", `${String(frame).padStart(4, "0")}.jpg`), await page.screenshot({ type: "jpeg", quality: 93 }));
      }
      await page.close();
    }));
    const page = await context.newPage(), shown = board.scenes[2].beats.map((beat) => beat.section);
    // Always three, so the cover stays balanced; the reel's own sections come first.
    const pictures = ["hero", ...new Set([...shown, ...survey.mobile.shots.map((shot) => shot.id)].filter((id) => id !== "hero"))].slice(0, 3);
    await words(page, coverHtml(board.hook, job.name, pictures.map((id) => `data:image/jpeg;base64,${survey.mobile.shots.find((shot) => shot.id === id).image.toString("base64")}`)));
    writeFileSync(path.join(workDir, "cover.jpg"), await page.screenshot({ type: "jpeg", quality: 93 }));
  } finally { await context.close(); }

  log("adding sound and checking");
  const silent = path.join(workDir, "silent.mp4"), out = path.join(workDir, "reel.mp4"), cover = path.join(workDir, "cover.jpg");
  ffmpeg(["-loop", "1", "-framerate", String(FPS), "-t", String(COVER_SECONDS), "-i", cover, "-framerate", String(FPS), "-i", path.join(workDir, "video", "%04d.jpg"), "-filter_complex",
    "[0:v]scale=1080:1920,setsar=1,format=yuv420p[a];[1:v]scale=1080:1920,setsar=1,format=yuv420p[b];[a][b]concat=n=2:v=1[v]", "-map", "[v]", "-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-color_range", "tv", silent]);
  mix(silent, out, { seconds: board.seconds, offset: COVER_SECONDS, parts, tempo, voices, music: board.music });
  const checks = checkReel({ job, film, parts, tempo, voiceSeconds, ratio, boxes, out, cover, at, screenFile, screenW, screenH, siteW, siteH, scale, chrome, total });
  for (const dir of ["screen", "video", "plate"]) rmSync(path.join(workDir, dir), { recursive: true, force: true });
  return { video: out, cover, checks: checks.list, score: checks.score, bytes: statSync(out).size, seconds: board.seconds };
}
