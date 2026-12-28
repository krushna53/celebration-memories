#!/usr/bin/env node
/**
 * Makes the reels waiting in /admin/template-reels and puts them up for review. Publishes nothing.
 *   node worker.mjs            make everything in the queue, then stop
 *   node worker.mjs --watch    keep looking every minute
 *   node worker.mjs --try <design> [laptop|phone]   no database: writes to ./output (add --voice to use cached or paid voice)
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, plus the key of any paid service switched on.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildStoryboard, reelCaption, reelHashtags, storyboardProblem } from "../../lib/template-reels/storyboard.ts";
import { launch, surveyDesign } from "./film.mjs";
import { renderReel } from "./render.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const SITE = process.env.REEL_SITE || "https://everymoment.in", CACHE = path.join(DIR, ".cache");
const log = (...words) => console.log(new Date().toLocaleTimeString("en-IN"), ...words);

/** Surveys are reused while the worker runs: a design's laptop and phone reels are made one after the other. */
const surveys = new Map();
const survey = (browser, url, names) => { if (!surveys.has(url)) { surveys.clear(); surveys.set(url, surveyDesign(browser, url, names).catch((error) => { surveys.delete(url); throw error; })); } return surveys.get(url); };

async function make(browser, { version, reel, settings, turn }, workDir, spend) {
  const url = SITE + version.preview_path, names = [version.config.bride, version.config.groom];
  log(`${version.name}, ${reel.style}, take ${reel.take}: looking at the design`);
  const seen = await survey(browser, url, names);
  const board = reel.storyboard ?? buildStoryboard({ style: reel.style, sections: seen.sections, seconds: settings.seconds, language: settings.language, turn, ai: settings.provider !== "photo" });
  const problem = storyboardProblem(board);
  if (problem) throw new Error(problem);
  const made = await renderReel(browser, { board, survey: seen, name: version.name, names, url, settings }, { workDir, cacheDir: CACHE, spend, log });
  return { ...made, board, survey: seen };
}

const layouts = [["desktop", "desktop"], ["mobile", "mobile"]];

if (args.includes("--try")) {
  const [design, style = "phone"] = args.slice(args.indexOf("--try") + 1).filter((arg) => !arg.startsWith("--"));
  const [bride, groom] = (process.env.REEL_NAMES ?? "").split(",").filter(Boolean);
  if (!design || !groom) throw new Error("Usage: REEL_NAMES=Bride,Groom node worker.mjs --try <design> [laptop|phone]");
  const settings = { provider: "photo", model: null, quality: "720p", seconds: Number(process.env.REEL_SECONDS || 20), language: "English", voice: args.includes("--voice") ? "elevenlabs" : "none", voice_id: null };
  const name = design.split("-").map((word) => word[0].toUpperCase() + word.slice(1)).join(" "), browser = await launch(), out = path.join(DIR, "output", `${design}-${style}`), from = Date.now();
  try {
    const made = await make(browser, { version: { name, preview_path: `/weddings/designs/${design}`, config: { bride, groom } }, reel: { style, take: 1 }, settings, turn: Number(process.env.REEL_TURN || 0) }, out, async (provider, _key, usd) => { throw new Error(`--try never spends money (${provider}, $${usd.toFixed(3)}).`); });
    for (const [key, layout] of layouts) for (const shot of made.survey[key].shots) writeFileSync(path.join(out, `${layout}-${shot.id}.jpg`), shot.image);
    log(`${made.video} (${(made.bytes / 1e6).toFixed(1)} MB, ${Math.round((Date.now() - from) / 1000)} s), score ${made.score}`);
    for (const check of made.checks) console.log(check.ok ? "  ok  " : check.blocking ? "  FAIL" : "  note", check.label, "·", check.detail);
  } finally { await browser.close(); }
} else {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed.");
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const rpc = async (name, body = {}) => {
    const reply = await fetch(`${base}/rest/v1/rpc/${name}`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    const json = await reply.json().catch(() => null);
    if (!reply.ok) throw new Error(json?.message ?? `${name} failed (${reply.status}).`);
    return json;
  };
  const upload = async (to, body, type) => {
    const reply = await fetch(`${base}/storage/v1/object/template-reels/${to}`, { method: "POST", headers: { ...headers, "Content-Type": type, "x-upsert": "true" }, body, signal: AbortSignal.timeout(300_000) });
    if (!reply.ok) throw new Error(`Upload failed (${reply.status}).`);
    return to;
  };
  /** Makes one waiting reel. False when there is none. */
  const next = async () => {
    const job = await rpc("template_reels_claim");
    if (!job) return false;
    const { reel, version, settings } = job, workDir = path.join(os.tmpdir(), `template-reel-${reel.id}`);
    let browser;
    try {
      browser = await launch();
      const rate = await rpc("template_reels_rate");
      const spend = (provider, cacheKey, usd) => rpc("template_reels_spend", { target: reel.id, by_provider: provider, key: cacheKey, amount: Math.ceil(usd * rate * 100) / 100 });
      const made = await make(browser, job, workDir, spend);
      const folder = `${version.template_id}/v${version.version}/${reel.style}-${reel.take}`, shots = [];
      for (const [side, layout] of layouts) for (const shot of made.survey[side].shots) shots.push({ id: shot.id, label: shot.label, layout, path: await upload(`${folder}/${layout}-${shot.id}.jpg`, shot.image, "image/jpeg") });
      await rpc("template_reels_finish", { target: reel.id, claimed: reel.claimed_at, result: {
        storyboard: made.board, provider: made.board.scenes.some((scene) => scene.source === "ai") ? settings.provider : "photo", seconds: made.seconds, shots, checks: made.checks, qa_score: made.score,
        caption: reelCaption(version.name, made.board), hashtags: reelHashtags(version.name),
        video_path: await upload(`${folder}/reel.mp4`, readFileSync(made.video), "video/mp4"), cover_path: await upload(`${folder}/cover.jpg`, readFileSync(made.cover), "image/jpeg"),
      } });
      log(`ready for review, score ${made.score}`);
    } catch (error) {
      log("failed:", error.message);
      await rpc("template_reels_fail", { target: reel.id, claimed: reel.claimed_at, reason: error.message.split("\n")[0] }).catch(() => {});
    } finally { await browser?.close(); rmSync(workDir, { recursive: true, force: true }); }
    return true;
  };
  mkdirSync(CACHE, { recursive: true });
  for (;;) {
    while (await next().catch((error) => { log("could not reach the queue:", error.message); return false; }));
    if (!args.includes("--watch")) break;
    await new Promise((done) => setTimeout(done, 60_000));
  }
}
