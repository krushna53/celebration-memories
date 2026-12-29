/** What a computer can honestly check about a finished reel. Hands, faces and taste are left to the owner. */
import { spawnSync } from "node:child_process";
import { COVER_SECONDS } from "../../lib/template-reels/storyboard.ts";
import { ffmpeg, H, W } from "./plates.mjs";
import { FPS, SAFE } from "./render.mjs";
import { probe } from "./sound.mjs";

const pixels = (args, size) => { const raw = ffmpeg([...args, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]); if (raw.length < size) throw new Error("A frame could not be read back."); return raw; };
/** 1 = the same picture, whatever its brightness; 0 = unrelated. */
export function likeness(a, b) {
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length, [ma, mb] = [mean(a), mean(b)];
  let top = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) { top += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da < 1 || db < 1 ? 0 : top / Math.sqrt(da * db);
}

/** Reads the finished MP4 back and compares the device's screen with what the real page looked like at that moment. */
function screenMatch({ out, at, screenFile, siteW, siteH, scale, chrome, parts }) {
  const moments = parts.filter((part) => part.scene === "reveal" || part.section).map((part) => Math.round((part.to - 0.35) * FPS));
  return Math.min(...moments.map((frame) => {
    const { warp, camera, screen } = at(frame), video = pixels(["-ss", String(COVER_SECONDS + (frame - 0.5) / FPS), "-i", out, "-frames:v", "1"], W * H * 3);
    const page = pixels(["-i", screenFile(screen), "-vf", `scale=${siteW}:${siteH}`], siteW * siteH * 3), seen = [], real = [];
    // Samples are averages of small patches, away from the edges and from thumbs.
    const patch = (raw, width, height, x, y, reach) => { let sum = 0, n = 0; for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) { const px = Math.round(x + dx), py = Math.round(y + dy); if (px >= 0 && py >= 0 && px < width && py < height) { const i = (py * width + px) * 3; sum += raw[i] * 0.3 + raw[i + 1] * 0.59 + raw[i + 2] * 0.11; n++; } } return n ? sum / n : null; };
    for (let row = 1; row < 48; row++) for (let col = 1; col < 32; col++) {
      const x = (0.1 + (0.8 * col) / 32) * siteW, y = (0.06 + (0.6 * row) / 48) * siteH, [u, v] = warp.map(x * scale, y * scale + chrome), sx = u * camera.zoom + camera.x, sy = v * camera.zoom + camera.y;
      // The subtitle may cover the top of a close-up.
      if (sx < 4 || sy < 520 || sx > W - 4 || sy > H - 4) continue;
      const reach = Math.max(1, Math.round((siteW / 160)));
      const a = patch(video, W, H, sx, sy, Math.max(1, Math.round(reach * scale * camera.zoom * 0.66))), b = patch(page, siteW, siteH, x, y, reach);
      if (a !== null && b !== null) { seen.push(a); real.push(b); }
    }
    return seen.length > 200 ? likeness(seen, real) : 0;
  }));
}

export function checkReel(input) {
  const { job, film, parts, tempo, voiceSeconds, ratio, boxes, out } = input, { board, names, survey } = job;
  const info = JSON.parse(probe(out, "stream=codec_type,codec_name,width,height,r_frame_rate,duration,pix_fmt")), video = info.streams.find((stream) => stream.codec_type === "video"), sound = info.streams.find((stream) => stream.codec_type === "audio");
  const list = [], check = (id, label, ok, detail, blocking = true) => list.push({ id, label, ok: Boolean(ok), detail, blocking });
  const has = (text) => names.every((name) => text.toLowerCase().includes(name.toLowerCase()));
  const years = (text) => [...new Set(text.match(/\b20[2-4]\d\b/g) ?? [])].sort().join(", ");
  const match = screenMatch(input);
  check("screen", "The screen shows the real page", match > 0.85, `${Math.round(match * 100)}% match with the design at its weakest moment`);
  check("names", "Right names on every layout", has(survey.desktop.words) && has(survey.mobile.words) && has(film.words), names.join(" & "));
  check("names-visible", "Names readable once it opens", film.readable, film.readable ? "Seen before the first section" : "The opening ran into the next scene");
  check("dates", "Same wedding date on every layout", years(survey.desktop.words) && years(survey.desktop.words) === years(film.words) && years(film.words) === years(survey.mobile.words), years(film.words) || "No year found");
  check("format", "Vertical MP4 that plays", video?.codec_name === "h264" && video.width === W && video.height === H && video.pix_fmt === "yuv420p" && video.r_frame_rate === "30/1", `${video?.width}×${video?.height}, ${video?.codec_name}`);
  check("length", "15 to 25 seconds", Math.abs(Number(video?.duration) - board.seconds) < 0.15, `${Number(video?.duration).toFixed(1)} s`);
  check("device", "Realistic screen shape", board.style === "laptop" ? ratio > 0.55 && ratio < 0.7 : ratio > 1.9 && ratio < 2.25, `1 : ${ratio.toFixed(2)}`);
  const outside = boxes.filter(([left, top, right, bottom]) => left < SAFE.left - 1 || top < SAFE.top || right > SAFE.right + 1 || bottom > SAFE.bottom).length;
  check("safe", "Words clear of Instagram's buttons", boxes.length > 0 && outside === 0, outside ? `${outside} frames outside` : "All inside");
  const loud = /max_volume: (-?[\d.]+)/.exec(spawnSync("ffmpeg", ["-hide_banner", "-i", out, "-af", "volumedetect", "-vn", "-f", "null", "-"], { encoding: "utf8" }).stderr)?.[1];
  check("sound", "Has sound", sound && (board.music === "none" && !voiceSeconds ? true : Number(loud) > -20), loud ? `Peak ${loud} dB` : "Silent");
  const late = voiceSeconds?.some((seconds, index) => parts[index].from + 0.08 + seconds / tempo > parts[index].to + 0.02);
  check("sync", "Voice and subtitles together", !late, voiceSeconds ? `Each line ends inside its scene${tempo > 1.005 ? `, spoken ${Math.round((tempo - 1) * 100)}% faster` : ""}` : "Subtitles only");
  check("voice", "Has a voiceover", Boolean(voiceSeconds), voiceSeconds ? "Yes" : "Voiceover is off in the settings", false);
  check("pace", "Opening plays at a natural speed", film.speed <= 1.8, `${film.speed.toFixed(1)}× speed`, false);
  return { list, score: Math.round((100 * list.filter((item) => item.ok).length) / list.length) };
}
