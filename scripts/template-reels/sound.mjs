/** Voiceover lines and the final mix. A line is only ever paid for once: the same words, voice and service reuse the file. */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { REEL_MUSIC } from "../../lib/reel-music.ts";
import { ffmpeg } from "./plates.mjs";

export const probe = (file, entries, extra = []) => execFileSync("ffprobe", ["-v", "error", ...extra, "-show_entries", entries, "-of", "json", file], { encoding: "utf8" });
export const lengthOf = (file) => Number(JSON.parse(probe(file, "format=duration")).format.duration);
/** How the words should sound; the subtitle keeps the written form. */
const spoken = (line) => line.replace(/everymoment\.in/gi, "every moment dot in").replace(/EveryMoment/g, "Every Moment").replace(/\bRSVP\b/g, "R S V P").replace(/\bPDF\b/g, "P D F");

const SERVICES = {
  // Prices per character: ElevenLabs quoted $0.00036 on 28 Dec 2026. OpenAI bills by the minute of audio, about this much.
  elevenlabs: { key: "ELEVENLABS_API_KEY", voice: "hdeTZoQfpgygSQ6gvmZH", usdPerCharacter: 0.00037, request: (text, voice, key) => [`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, { "xi-api-key": key }, { text, model_id: "eleven_multilingual_v2" }] },
  openai: { key: "OPENAI_API_KEY", voice: "marin", usdPerCharacter: 0.00002, request: (text, voice, key) => ["https://api.openai.com/v1/audio/speech", { Authorization: `Bearer ${key}` }, { model: "gpt-4o-mini-tts", voice, input: text, response_format: "mp3", instructions: "Warm, natural Indian English. A friend showing something lovely, unhurried, never salesy." }] },
};

/** One file per line, or null when the reel has no voiceover. `spend(provider, key, usd)` runs before each paid call. */
export async function speak(lines, settings, cacheDir, spend) {
  if (settings.voice === "none") return null;
  const service = SERVICES[settings.voice], voice = settings.voice_id || service.voice, key = process.env[service.key];
  mkdirSync(cacheDir, { recursive: true });
  const files = [];
  for (const line of lines) {
    const text = spoken(line), id = createHash("sha256").update([settings.voice, voice, text].join("|")).digest("hex").slice(0, 32), file = path.join(cacheDir, `${id}.mp3`);
    files.push(file);
    if (existsSync(file)) continue;
    if (!key) throw new Error(`The voiceover needs ${service.key} on the computer that makes the reels.`);
    await spend(settings.voice, id, text.length * service.usdPerCharacter);
    const [url, headers, body] = service.request(text, voice, key);
    const reply = await fetch(url, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
    if (!reply.ok) throw new Error(`The voiceover service refused (${reply.status}).`);
    // Silence at the ends would push the subtitles out of step.
    writeFileSync(`${file}.raw`, Buffer.from(await reply.arrayBuffer()));
    trimSilence(`${file}.raw`, `${file}.tmp.mp3`);
    renameSync(`${file}.tmp.mp3`, file);
  }
  return files;
}
export const trimSilence = (from, to) => {
  const cut = "silenceremove=start_periods=1:start_threshold=-45dB";
  ffmpeg(["-i", from, "-af", `${cut},areverse,${cut},areverse`, "-ar", "44100", "-q:a", "2", to]);
};

/** Adds sound to the silent video. Voice leads; music sits well under it and fades out. */
export function mix(silent, out, { seconds, offset, parts, tempo, voices, music }) {
  const inputs = ["-i", silent], filters = [], names = [];
  let index = 1;
  const url = REEL_MUSIC[music]?.url;
  if (url) {
    inputs.push("-stream_loop", "-1", "-i", url);
    filters.push(`[${index++}:a]aresample=44100,aformat=channel_layouts=stereo,atrim=0:${seconds},volume=${voices ? 0.16 : 0.7},afade=t=in:d=0.4,afade=t=out:st=${seconds - 1.5}:d=1.5[music]`);
    names.push("[music]");
  }
  voices?.forEach((file, line) => {
    inputs.push("-i", file);
    const at = Math.round((offset + parts[line].from + 0.08) * 1000);
    filters.push(`[${index++}:a]aresample=44100,aformat=channel_layouts=stereo,atempo=${tempo.toFixed(3)},adelay=${at}:all=1[voice${line}]`);
    names.push(`[voice${line}]`);
  });
  if (!names.length) { filters.push(`anullsrc=r=44100:cl=stereo,atrim=0:${seconds}[quiet]`); names.push("[quiet]"); }
  const level = url || voices ? ",loudnorm=I=-15:TP=-1.5:LRA=11" : "";
  filters.push(`${names.join("")}amix=inputs=${names.length}:duration=longest:normalize=0,apad,atrim=0:${seconds}${level},aresample=44100[sound]`);
  ffmpeg([...inputs, "-filter_complex", filters.join(";"), "-map", "0:v", "-map", "[sound]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", String(seconds), "-movflags", "+faststart", out]);
}
