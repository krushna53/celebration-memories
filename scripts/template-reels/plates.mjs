/** Finds the green screen in a photo or clip, cuts it out, and works out how to lay a flat page onto it. */
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const W = 1080, H = 1920;
const DIR = path.dirname(fileURLToPath(import.meta.url));
/** rows: where the screen's sides are clear of thumbs. grow: pixels the page reaches under the frame. */
const SHAPE = { desk: { rows: [0.3, 0.7], grow: 5 }, hands: { rows: [0.15, 0.4], grow: 4 }, friends: { rows: [0.12, 0.3], grow: 2 } };
export const ffmpeg = (args, options = {}) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { maxBuffer: 1 << 28, ...options });
export const plateFile = (plate) => path.join(DIR, "plates", `${plate}.jpg`);
const FIT = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`;

/** Fits a line to each side of the green area, away from corners and fingers, and intersects them. */
export function detectScreen(rgb, { rows, grow }) {
  const green = (x, y) => { const i = (y * W + x) * 3; return rgb[i + 1] > 120 && rgb[i + 1] > rgb[i] * 1.5 && rgb[i + 1] > rgb[i + 2] * 1.5; };
  // Plants are green too: keep only the rows and columns with a long green run.
  const run = (length, test) => { let best = 0, now = 0; for (let v = 0; v < length; v += 2) { now = test(v) ? now + 2 : 0; if (now > best) best = now; } return best; };
  const ys = [], xs = [];
  for (let y = 0; y < H; y += 2) if (run(W, (x) => green(x, y)) > 80) ys.push(y);
  if (ys.length < 40) throw new Error("No green screen in the picture.");
  const [top, bottom] = [ys[0], ys.at(-1)];
  for (let x = 0; x < W; x += 2) { let now = 0, best = 0; for (let y = top; y <= bottom; y += 2) { now = green(x, y) ? now + 2 : 0; if (now > best) best = now; } if (best > (bottom - top) * 0.35) xs.push(x); }
  const [left, right] = [xs[0], xs.at(-1)];
  const scan = (from, to, test) => { const by = from <= to ? 1 : -1; for (let v = from; v !== to + by; v += by) if (test(v) && test(v + by * 3)) return v; throw new Error("The green screen has no clear edge."); };
  const cols = [0.3, 0.7].map((f) => Math.round(left + f * (right - left))), lines = rows.map((f) => Math.round(top + f * (bottom - top)));
  const pad = 6;
  const sides = {
    t: cols.map((x) => [x, scan(Math.max(0, top - pad), bottom, (y) => green(x, y))]), b: cols.map((x) => [x, scan(Math.min(H - 4, bottom + pad), top, (y) => green(x, y))]),
    l: lines.map((y) => [scan(Math.max(0, left - pad), right, (x) => green(x, y)), y]), r: lines.map((y) => [scan(Math.min(W - 4, right + pad), left, (x) => green(x, y)), y]),
  };
  const meet = ([[x1, y1], [x2, y2]], [[x3, y3], [x4, y4]]) => { const d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4), a = x1 * y2 - y1 * x2, b = x3 * y4 - y3 * x4; return [(a * (x3 - x4) - (x1 - x2) * b) / d, (a * (y3 - y4) - (y1 - y2) * b) / d]; };
  const corners = [meet(sides.t, sides.l), meet(sides.t, sides.r), meet(sides.b, sides.r), meet(sides.b, sides.l)];
  const mid = [0, 1].map((axis) => corners.reduce((sum, corner) => sum + corner[axis], 0) / 4);
  return corners.map(([x, y]) => { const far = Math.hypot(x - mid[0], y - mid[1]); return [x + ((x - mid[0]) / far) * grow, y + ((y - mid[1]) / far) * grow]; });
}

/** Lays a w×h page onto the four corners (tl, tr, br, bl): CSS matrix, and the same map for one point. */
export function homography(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, k = (dx1 * dy3 - dx3 * dy1) / den;
  const a = (x1 - x0 + g * x1) / w, b = (x3 - x0 + k * x3) / h, d = (y1 - y0 + g * y1) / w, e = (y3 - y0 + k * y3) / h;
  return {
    css: `matrix3d(${[a, d, 0, g / w, b, e, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].map((v) => +v.toFixed(10)).join(",")})`,
    map: (u, v) => { const z = (g / w) * u + (k / h) * v + 1; return [(a * u + b * v + x0) / z, (d * u + e * v + y0) / z]; },
  };
}

/** Makes the green screen see-through. Only around the screen: the room's own colours and plants are left alone. */
function cutOut(rgb, quad) {
  const out = Buffer.alloc(W * H * 4), reach = 14;
  const [left, right] = [Math.min(...quad.map((c) => c[0])) - reach, Math.max(...quad.map((c) => c[0])) + reach], [top, bottom] = [Math.min(...quad.map((c) => c[1])) - reach, Math.max(...quad.map((c) => c[1])) + reach];
  for (let i = 0, from = 0, to = 0; i < W * H; i++, from += 3, to += 4) {
    const r = rgb[from], g = rgb[from + 1], b = rgb[from + 2], x = i % W, y = (i / W) | 0, most = Math.max(r, b);
    const near = x > left && x < right && y > top && y < bottom;
    out[to] = r; out[to + 2] = b;
    // Green light spilling onto the frame and fingers goes too.
    out[to + 1] = near ? Math.min(g, most) : g;
    out[to + 3] = near ? 255 - Math.max(0, Math.min(255, ((g - most - 24) * 255) / 110)) : 255;
  }
  return out;
}

const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Height ÷ width of the device's screen, averaged over opposite sides. */
export const screenRatio = ([tl, tr, br, bl]) => (side(tl, bl) + side(tr, br)) / (side(tl, tr) + side(bl, br));

/** The scene's cut-out pictures and screen corners: one of each for a photo, one per frame for a clip. */
export function preparePlate(plate, workDir, clip) {
  const dir = path.join(workDir, clip ? "clip" : "still");
  mkdirSync(dir, { recursive: true });
  const source = clip ?? plateFile(plate);
  const raw = ffmpeg(["-i", source, "-vf", clip ? `fps=30,${FIT}` : FIT, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 2 ** 31 - 1 });
  const size = W * H * 3, corners = [];
  for (let at = 0; at + size <= raw.length; at += size) corners.push(detectScreen(raw.subarray(at, at + size), SHAPE[plate]));
  // A clip's corners wobble by a pixel or so from frame to frame: average each with its neighbours.
  const smooth = corners.map((_, frame) => [0, 1, 2, 3].map((corner) => [0, 1].map((axis) => { const near = corners.slice(Math.max(0, frame - 2), frame + 3); return near.reduce((sum, quad) => sum + quad[corner][axis], 0) / near.length; })));
  corners.forEach((quad, frame) => {
    const cut = cutOut(raw.subarray(frame * size, (frame + 1) * size), smooth[frame]);
    ffmpeg(["-loglevel", "fatal", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-i", "-", "-compression_level", "1", path.join(dir, `${String(frame).padStart(4, "0")}.png`)], { input: cut });
  });
  return { corners: smooth, pictures: readdirSync(dir).sort().map((name) => path.join(dir, name)) };
}
export const dataUri = (file, type) => `data:${type};base64,${readFileSync(file).toString("base64")}`;
