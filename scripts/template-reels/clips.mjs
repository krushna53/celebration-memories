/** Buys one AI clip of a scene photo, or reuses it. Never retries a paid request by itself. */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { clipPlan, REEL_PROVIDERS } from "../../lib/template-reels/providers.ts";
import { ffmpeg, H, plateFile, W } from "./plates.mjs";

const PROMPT = {
  laptop: "Locked camera. The laptop stays perfectly still and its screen stays one flat, solid bright green with nothing on it. Only the room lives: soft light shifts, curtains and leaves move slightly, faint steam rises from the cup. Photorealistic. No text, no logos, no new objects.",
  phone: "Nearly locked camera. The hands keep holding the phone steady, with tiny natural finger and breathing movement; fingers never cross the screen, which stays one flat, solid bright green with nothing on it. Background light shifts softly. Photorealistic hands with five fingers. No text, no logos, no new objects.",
};
const HOLD = { method: "GET" };

export async function sceneClip({ board, scene, seconds, settings, cacheDir, spend, fetcher = fetch, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
  const provider = REEL_PROVIDERS[settings.provider];
  if (!provider) throw new Error("This scene asks for an AI clip, but no video provider is chosen in the settings.");
  const plan = clipPlan(settings.provider, settings.model, settings.quality, Math.ceil(seconds));
  mkdirSync(cacheDir, { recursive: true });
  const still = path.join(cacheDir, `${board.plate}-still.jpg`);
  if (!existsSync(still)) ffmpeg(["-i", plateFile(board.plate), "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},scale=720:1280`, "-q:v", "2", still]);
  const image = readFileSync(still).toString("base64"), prompt = PROMPT[board.style];
  const id = createHash("sha256").update([settings.provider, plan.model, plan.quality, plan.seconds, prompt, image, scene.id, scene.take].join("|")).digest("hex").slice(0, 32);
  const file = path.join(cacheDir, `${id}.mp4`), note = path.join(cacheDir, `${id}.job`);
  if (existsSync(file)) return { file, id, usd: 0 };
  const key = process.env[provider.keyName];
  if (!key) throw new Error(`${provider.label} needs ${provider.keyName} on the computer that makes the reels.`);
  const call = async ({ url, headers, body }) => {
    const reply = await fetcher(url, body ? { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) } : { ...HOLD, headers, signal: AbortSignal.timeout(30_000) });
    const json = await reply.json().catch(() => ({}));
    return { ok: reply.ok, status: reply.status, json };
  };
  let job = existsSync(note) ? readFileSync(note, "utf8") : "", usd = 0;
  // "sent" without an id: the request may have been billed, so a person decides.
  if (job === "sent") throw new Error(`${provider.label} may already have made this clip. Check its dashboard, then redo the scene.`);
  if (!job) {
    await spend(settings.provider, id, plan.usd);
    usd = plan.usd;
    writeFileSync(note, "sent");
    const started = await call(provider.start({ ...plan, prompt, image }, key));
    job = provider.startedId(started.json) ?? "";
    if (!started.ok || !job) throw new Error(`${provider.label} refused the clip (${started.status}).`);
    writeFileSync(note, job);
  }
  for (let tries = 0; tries < 90; tries++) {
    await wait(8000);
    const state = await call(provider.poll(job, key)).then((reply) => (reply.ok ? provider.read(reply.json) : { state: "working" }), () => ({ state: "working" }));
    if (state.state === "failed") throw new Error(`${provider.label}: ${state.reason}`);
    if (state.state !== "done") continue;
    const from = new URL(state.url);
    if (from.protocol !== "https:" || !provider.hosts.some((host) => from.hostname === host || from.hostname.endsWith(`.${host}`))) throw new Error(`${provider.label} returned a clip from an unexpected address (${from.hostname}).`);
    const video = await fetcher(from, { headers: provider.keyed ? provider.poll(job, key).headers : {}, signal: AbortSignal.timeout(120_000) });
    if (!video.ok) throw new Error(`${provider.label}'s clip could not be downloaded (${video.status}).`);
    writeFileSync(`${file}.tmp`, Buffer.from(await video.arrayBuffer()));
    renameSync(`${file}.tmp`, file);
    return { file, id, usd };
  }
  throw new Error(`${provider.label} is taking too long. Try again later: the clip is not bought twice.`);
}
