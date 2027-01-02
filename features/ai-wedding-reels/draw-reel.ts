import {
  activeScenes, reelDate, reelSeconds, reelTime, SCENE_LENGTH, SCENE_STEP,
  type Reel, type ReelDetails, type ReelScene,
} from "@/lib/ai-wedding-reels";

/** Everything is laid out on this size; the canvas may be smaller (preview) or equal (MP4). */
export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;

const DISPLAY = "'Reel Display','Reel Deva','Reel Beng','Reel Gujr','Reel Telu',Georgia,serif";
const ITALIC = "'Reel Italic','Reel Deva','Reel Beng','Reel Gujr','Reel Telu',Georgia,serif";
const BODY = "'Reel Body','Reel Body Deva','Reel Beng','Reel Gujr','Reel Telu',Georgia,serif";

const FONT_FILES: [family: string, file: string][] = [
  ["Reel Display", "playfair-display-500"], ["Reel Italic", "playfair-display-italic-variable"], ["Reel Body", "cormorant-garamond-600"],
  ["Reel Deva", "tiro-devanagari-hindi-400"], ["Reel Body Deva", "mukta-500"],
  ["Reel Beng", "noto-serif-bengali-400"], ["Reel Gujr", "noto-serif-gujarati-400"], ["Reel Telu", "noto-serif-telugu-400"],
];
let fonts: Promise<void> | null = null;
/** Canvas text doesn't wait for fonts, so they have to be ready before the first draw. */
export function loadReelFonts(): Promise<void> {
  fonts ??= Promise.all(FONT_FILES.map(async ([family, file]) => {
    try {
      document.fonts.add(await new FontFace(family, `url(/ai-wedding-reels/fonts/${file}.woff2)`).load());
    } catch {
      // The next font in the list is used instead.
    }
  })).then(() => undefined);
  return fonts;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => 1 - (1 - clamp(v)) ** 3;

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

interface Row { text: string; font: string; size: number; gap?: number; maxLines?: number; colour?: string }

/** Sizes each row to fit, then returns the lines with their heights. */
function layout(ctx: CanvasRenderingContext2D, rows: Row[], width: number) {
  const out: { text: string; font: string; height: number; colour?: string; row: number }[] = [];
  rows.forEach((row, index) => {
    if (!row.text) return;
    let size = row.size;
    let lines: string[];
    for (;;) {
      ctx.font = `${size}px ${row.font}`;
      lines = wrap(ctx, row.text, width);
      const fits = lines.length <= (row.maxLines ?? 1) && lines.every((l) => ctx.measureText(l).width <= width);
      if (fits || size <= 26) break;
      size -= 2;
    }
    lines.forEach((text, i) => out.push({ text, font: `${size}px ${row.font}`, height: size * 1.22 + (i === 0 ? row.gap ?? 0 : 0), colour: row.colour, row: index }));
  });
  return out;
}

function drawRows(ctx: CanvasRenderingContext2D, rows: Row[], box: { x: number; y: number; width: number; height: number; align: "top" | "middle" }, style: { colour: string; glow: string | null }, seen: (row: number) => number) {
  ctx.save();
  let lines = layout(ctx, rows, box.width);
  let total = lines.reduce((sum, l) => sum + l.height, 0);
  // Long details: shrink the whole block rather than run over the picture.
  for (let k = 0.94; total > box.height && k > 0.5; k -= 0.06) {
    lines = layout(ctx, rows.map((r) => ({ ...r, size: r.size * k, gap: (r.gap ?? 0) * k })), box.width);
    total = lines.reduce((sum, l) => sum + l.height, 0);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let y = box.align === "middle" ? box.y + (box.height - total) / 2 : box.y;
  const alpha = ctx.globalAlpha;
  for (const l of lines) {
    y += l.height;
    const shown = ease(seen(l.row));
    if (!shown) continue;
    ctx.globalAlpha = alpha * shown;
    ctx.font = l.font;
    ctx.fillStyle = l.colour ?? style.colour;
    if (style.glow) {
      ctx.shadowColor = style.glow;
      ctx.shadowBlur = 26;
    }
    ctx.fillText(l.text, box.x, y - l.height * 0.22 + (1 - shown) * 26);
  }
  ctx.restore();
}

/** A rule with a small diamond, used between the names and the date. */
function ornament(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, colour: string) {
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = colour;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - width / 2, y); ctx.lineTo(x - 24, y);
  ctx.moveTo(x + 24, y); ctx.lineTo(x + width / 2, y);
  ctx.stroke();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-7, -7, 14, 14);
  ctx.restore();
}

/** A #rrggbb colour moved towards white (255) or black (0). */
const mix = (hex: string, to: number, amount: number) =>
  `rgb(${[1, 3, 5].map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * (1 - amount) + to * amount)).join()})`;

const noise = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** Petals swept across the join between two scenes. `p` runs 0 to 1. */
function petals(ctx: CanvasRenderingContext2D, colours: string[], p: number, seed: number) {
  ctx.save();
  for (let i = 0; i < 90; i++) {
    const r = (k: number) => noise(seed * 31 + i * 7 + k);
    const q = p * 1.5 - r(1) * 0.5;
    if (q <= 0 || q >= 1) continue;
    const size = 20 + r(2) * 46;
    ctx.save();
    ctx.globalAlpha *= Math.sin(q * Math.PI) ** 0.5;
    ctx.translate(r(3) * REEL_WIDTH * 1.3 - q * 260, -120 + q * (REEL_HEIGHT + 240) * (0.55 + r(4) * 0.6));
    ctx.rotate(r(5) * 6 + q * (3 + r(6) * 5));
    ctx.scale(1, 0.45 + 0.4 * Math.abs(Math.sin(q * 7 + i)));
    const colour = colours[i % colours.length] ?? "#ffffff";
    const shade = ctx.createRadialGradient(-size * 0.25, -size * 0.45, 0, 0, 0, size * 1.1);
    shade.addColorStop(0, mix(colour, 255, 0.45));
    shade.addColorStop(0.5, colour);
    shade.addColorStop(1, mix(colour, 0, 0.28));
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.bezierCurveTo(size * 0.9, -size * 0.5, size * 0.7, size * 0.7, 0, size);
    ctx.bezierCurveTo(-size * 0.7, size * 0.7, -size * 0.9, -size * 0.5, 0, -size);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function cover(ctx: CanvasRenderingContext2D, image: CanvasImageSource, width: number, height: number) {
  const k = Math.max(REEL_WIDTH / width, REEL_HEIGHT / height);
  ctx.drawImage(image, (REEL_WIDTH - width * k) / 2, (REEL_HEIGHT - height * k) / 2, width * k, height * k);
}

function sceneText(ctx: CanvasRenderingContext2D, scene: ReelScene, d: ReelDetails, local: number) {
  const light = scene.space.text === "light";
  const atTop = scene.space.at === "top";
  if (scene.id === "udaipur-mehndi") {
    // This picture stops at a hard line above blank paper; blend the two.
    const edge = ctx.createLinearGradient(0, 1130, 0, 1400);
    edge.addColorStop(0, "rgba(247,236,205,0)");
    edge.addColorStop(0.8, "rgba(247,236,205,1)");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 1130, REEL_WIDTH, 270);
  }
  // A soft wash behind the words keeps them readable whatever the picture does.
  const shade = ctx.createLinearGradient(0, atTop ? 0 : REEL_HEIGHT, 0, atTop ? 900 : REEL_HEIGHT - 900);
  const rgb = light ? "12,8,20" : "255,246,228";
  shade.addColorStop(0, `rgba(${rgb},${light ? 0.55 : 0.72})`);
  shade.addColorStop(0.55, `rgba(${rgb},${light ? 0.36 : 0.58})`);
  shade.addColorStop(1, `rgba(${rgb},0)`);
  ctx.save();
  ctx.globalAlpha *= ease((local - 0.3) / 1);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
  ctx.restore();

  const style = { colour: light ? "#fff6e2" : "#561025", glow: light ? "rgba(0,0,0,.6)" : "rgba(255,246,228,.95)" };
  const accent = light ? "#ffdf9a" : "#8a3a12";
  const seen = (row: number) => (local - 0.8 - row * 0.28) / 0.9;
  const box = { x: REEL_WIDTH / 2, y: atTop ? 110 : REEL_HEIGHT - (scene.kind === "couple" ? 720 : 640), width: 900, height: atTop ? 640 : scene.kind === "couple" ? 620 : 480, align: atTop ? "top" as const : "middle" as const };

  // The words leave just before the next scene arrives.
  ctx.save();
  ctx.globalAlpha *= clamp((SCENE_STEP + 0.15 - local) / 0.5);
  sceneWords(ctx, scene, d, box, style, accent, seen);
  ctx.restore();
}

function sceneWords(ctx: CanvasRenderingContext2D, scene: ReelScene, d: ReelDetails, box: Parameters<typeof drawRows>[2], style: Parameters<typeof drawRows>[3], accent: string, seen: (row: number) => number) {
  if (scene.kind === "couple") {
    drawRows(ctx, [
      { text: d.intro, font: BODY, size: 46, maxLines: 2 },
      { text: d.first, font: DISPLAY, size: 128, gap: 22 },
      { text: d.joiner, font: ITALIC, size: 58, colour: accent },
      { text: d.second, font: DISPLAY, size: 128 },
      { text: reelDate(d.date, d.lang), font: BODY, size: 48, gap: 26 },
      { text: d.city, font: BODY, size: 48 },
    ], box, style, seen);
    return;
  }
  const join = (...parts: string[]) => parts.filter(Boolean).join("  ·  ");
  const s = d.scenes[scene.id];
  if (!s) return;
  drawRows(ctx, [
    { text: s.title, font: DISPLAY, size: 116, maxLines: 2 },
    { text: reelDate(s.date, d.lang), font: BODY, size: 50, gap: 26 },
    { text: join(reelTime(s.time, d.lang), s.venue), font: BODY, size: 50, maxLines: 2 },
    { text: s.note, font: ITALIC, size: 44, maxLines: 2, gap: 14, colour: accent },
  ], box, style, seen);
}

function closingCard(ctx: CanvasRenderingContext2D, reel: Reel, d: ReelDetails, local: number) {
  const { paper, line, ink } = reel.card;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
  const glow = ctx.createRadialGradient(540, 860, 100, 540, 960, 1150);
  glow.addColorStop(0, "rgba(255,255,255,.75)");
  glow.addColorStop(1, "rgba(160,110,50,.16)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  // A scalloped arch inside a plain frame.
  ctx.save();
  ctx.strokeStyle = line;
  ctx.lineWidth = 3;
  ctx.strokeRect(46, 46, REEL_WIDTH - 92, REEL_HEIGHT - 92);
  ctx.lineWidth = 5;
  const left = 100, right = REEL_WIDTH - 100, spring = 560, n = 7;
  ctx.beginPath();
  ctx.moveTo(left, REEL_HEIGHT - 100);
  ctx.lineTo(left, spring);
  let px = left, py = spring;
  for (let i = 1; i <= n; i++) {
    const a = Math.PI - (Math.PI * i) / n;
    const x = 540 + Math.cos(a) * (right - 540), y = spring - Math.sin(a) * 400;
    const mx = (px + x) / 2, my = (py + y) / 2, out = Math.hypot(mx - 540, my - spring) || 1;
    ctx.quadraticCurveTo(mx + ((mx - 540) / out) * 54, my + ((my - spring) / out) * 54, x, y);
    px = x; py = y;
  }
  ctx.lineTo(right, REEL_HEIGHT - 100);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  const seen = (row: number) => (local - 0.5 - row * 0.16) / 0.8;
  const style = { colour: ink, glow: null };
  drawRows(ctx, [
    { text: d.first, font: DISPLAY, size: 120 },
    { text: d.joiner, font: ITALIC, size: 56, colour: line },
    { text: d.second, font: DISPLAY, size: 120 },
  ], { x: 540, y: 400, width: 740, height: 440, align: "middle" }, style, seen);
  ctx.save();
  ctx.globalAlpha *= ease(seen(3));
  ornament(ctx, 540, 900, 420, line);
  ctx.restore();
  drawRows(ctx, [
    { text: reelDate(d.date, d.lang), font: BODY, size: 66 },
    { text: reelTime(d.time, d.lang), font: BODY, size: 66 },
    { text: d.venue, font: BODY, size: 58, maxLines: 3, gap: 44 },
    { text: d.closing, font: ITALIC, size: 52, maxLines: 2, gap: 64 },
    { text: d.families, font: BODY, size: 54, maxLines: 2, gap: 24 },
    { text: d.contact, font: BODY, size: 54, maxLines: 2, gap: 44 },
  ], { x: 540, y: 950, width: 780, height: 790, align: "top" }, style, (row) => seen(row + 3));
}

let layer: HTMLCanvasElement | null = null;
function layerLike(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  layer ??= document.createElement("canvas");
  if (layer.width !== canvas.width || layer.height !== canvas.height) {
    layer.width = canvas.width;
    layer.height = canvas.height;
  }
  return layer.getContext("2d");
}

export interface ReelFrame { image: CanvasImageSource; width: number; height: number }

/** Draws the whole reel at `t` seconds. `frame` gives the picture for a scene, or null while it loads. */
export function drawReel(canvas: HTMLCanvasElement, { reel, details, t, frame, watermark }: {
  reel: Reel; details: ReelDetails; t: number; frame: (scene: ReelScene, index: number) => ReelFrame | null; watermark: boolean;
}): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const scenes = activeScenes(reel, details);
  const k = canvas.width / REEL_WIDTH;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = reel.card.paper;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  const overlap = SCENE_LENGTH - SCENE_STEP;
  for (let i = 0; i <= scenes.length; i++) {
    const local = t - i * SCENE_STEP;
    const scene = scenes[i];
    if (local < 0 || (scene && local >= SCENE_LENGTH)) continue;
    const alpha = i === 0 ? 1 : clamp(local / overlap);
    // A scene that's fading in is finished on its own canvas first, so its layers fade as one picture.
    const target: CanvasRenderingContext2D | null = alpha < 1 ? layerLike(canvas) : ctx;
    if (!target) continue;
    target.setTransform(k, 0, 0, k, 0, 0);
    if (scene) {
      const picture = frame(scene, i);
      if (picture) {
        cover(target, picture.image, picture.width, picture.height);
        sceneText(target, scene, details, local);
      } else if (target !== ctx) target.clearRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
    } else {
      closingCard(target, reel, details, local);
    }
    if (target !== ctx) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(target.canvas, 0, 0, REEL_WIDTH, REEL_HEIGHT);
      ctx.restore();
    }
  }
  for (let i = 1; i <= scenes.length; i++) {
    const p = (t - i * SCENE_STEP + 0.6) / (overlap + 1.4);
    if (p > 0 && p < 1) petals(ctx, reel.petals, p, i);
  }
  if (watermark) {
    ctx.save();
    ctx.translate(540, 1180);
    ctx.rotate(-0.42);
    ctx.textAlign = "center";
    ctx.font = "600 92px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,.34)";
    ctx.strokeStyle = "rgba(30,20,40,.16)";
    ctx.lineWidth = 2;
    for (const y of [-420, 0, 420]) {
      ctx.fillText("EveryMoment preview", 0, y);
      ctx.strokeText("EveryMoment preview", 0, y);
    }
    ctx.restore();
  }
}

export const secondsOf = (reel: Reel, details: ReelDetails) => reelSeconds(activeScenes(reel, details).length);
