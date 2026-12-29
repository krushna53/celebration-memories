import type { ReelProvider } from "../../types/template-reels";

/**
 * AI video providers for template reels, used by scripts/template-reels (Node, no build step: keep imports relative).
 * All of them do one job here: bring one of our green-screen photos to life. They never see or draw the wedding
 * website, which is placed on the green screen afterwards.
 *
 * Request formats and prices read from the providers' own docs on 28 Dec 2026. Google's price page could not be
 * read that day, so Veo's price is unconfirmed. HeyGen is left out: its API makes talking presenters, not scenes.
 */
export interface ClipRequest {
  model: string;
  quality: "720p" | "1080p";
  seconds: number;
  prompt: string;
  /** JPEG, base64. */
  image: string;
}

type Json = Record<string, unknown>;
interface HttpRequest { url: string; headers: Record<string, string>; body?: Json }
export type ClipState = { state: "working" } | { state: "failed"; reason: string } | { state: "done"; url: string };

interface Provider {
  label: string;
  /** Environment variable on the machine that runs the worker. Never in the website or the database. */
  keyName: string;
  docs: string;
  models: Record<string, { label: string; usdPerSecond: Partial<Record<"720p" | "1080p", number>>; seconds: number[] }>;
  start: (clip: ClipRequest, key: string) => HttpRequest;
  startedId: (reply: Json) => string | undefined;
  poll: (id: string, key: string) => HttpRequest;
  read: (reply: Json) => ClipState;
  /** Hosts a finished clip may come from; the key is sent only when `keyed`. */
  hosts: string[];
  keyed?: boolean;
}

const get = (value: unknown, ...path: (string | number)[]): unknown =>
  path.reduce<unknown>((at, key) => (at && typeof at === "object" ? (at as Record<string | number, unknown>)[key] : undefined), value);
const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);
const bearer = (key: string) => ({ Authorization: `Bearer ${key}`, "Content-Type": "application/json" });
const uri = (image: string) => `data:image/jpeg;base64,${image}`;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
const finished = (url: unknown): ClipState => (text(url) ? { state: "done", url: url as string } : { state: "failed", reason: "The provider returned no video." });
const failed = (reason: unknown): ClipState => ({ state: "failed", reason: text(reason) ?? "The provider refused or failed this clip." });

export const REEL_PROVIDERS: Record<Exclude<ReelProvider, "photo">, Provider> = {
  runway: {
    label: "Runway",
    keyName: "RUNWAYML_API_SECRET",
    docs: "https://docs.dev.runwayml.com/guides/pricing/",
    models: {
      gen4_turbo: { label: "Gen-4 Turbo", usdPerSecond: { "720p": 0.05 }, seconds: [5, 10] },
      "gen4.5": { label: "Gen-4.5", usdPerSecond: { "720p": 0.12 }, seconds: [5, 10] },
    },
    start: (clip, key) => ({
      url: "https://api.dev.runwayml.com/v1/image_to_video",
      headers: { ...bearer(key), "X-Runway-Version": "2024-11-06" },
      body: { model: clip.model, promptImage: uri(clip.image), promptText: clip.prompt, ratio: "720:1280", duration: clip.seconds },
    }),
    startedId: (reply) => text(reply.id),
    poll: (id, key) => ({ url: `https://api.dev.runwayml.com/v1/tasks/${encodeURIComponent(id)}`, headers: { ...bearer(key), "X-Runway-Version": "2024-11-06" } }),
    read: (reply) => (reply.status === "SUCCEEDED" ? finished(get(reply, "output", 0)) : reply.status === "FAILED" || reply.status === "CANCELLED" ? failed(reply.failure) : { state: "working" }),
    hosts: ["cloudfront.net", "runwayml.com"],
  },
  kling: {
    label: "Kling",
    keyName: "KLING_API_KEY",
    docs: "https://kling.ai/document-api/pricing/base/video",
    models: { "kling-3.0-turbo": { label: "Kling 3.0 Turbo", usdPerSecond: { "720p": 0.112, "1080p": 0.14 }, seconds: range(3, 15) } },
    start: (clip, key) => ({
      url: `https://api-singapore.klingai.com/image-to-video/${clip.model}`,
      headers: bearer(key),
      body: {
        contents: [{ type: "prompt", text: clip.prompt }, { type: "first_frame", url: clip.image }],
        settings: { resolution: clip.quality, duration: clip.seconds },
        options: { watermark_info: { enabled: false } },
      },
    }),
    startedId: (reply) => text(get(reply, "data", "id")),
    poll: (id, key) => ({ url: `https://api-singapore.klingai.com/tasks?task_ids=${encodeURIComponent(id)}`, headers: bearer(key) }),
    read: (reply) => {
      const task = get(reply, "data", 0);
      const status = get(task, "status");
      return status === "succeeded" ? finished(get(task, "outputs", 0, "url")) : status === "failed" ? failed(get(task, "message")) : { state: "working" };
    },
    hosts: ["klingai.com", "kling.ai", "kwaicdn.com", "ksyuncs.com"],
  },
  veo: {
    label: "Google Veo",
    keyName: "GEMINI_API_KEY",
    docs: "https://ai.google.dev/gemini-api/docs/pricing",
    models: {
      "veo-3.1-fast-generate-preview": { label: "Veo 3.1 Fast", usdPerSecond: { "720p": 0.15, "1080p": 0.15 }, seconds: [4, 6, 8] },
      "veo-3.1-generate-preview": { label: "Veo 3.1", usdPerSecond: { "720p": 0.4, "1080p": 0.4 }, seconds: [4, 6, 8] },
    },
    start: (clip, key) => ({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${clip.model}:predictLongRunning`,
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: {
        instances: [{ prompt: clip.prompt, image: { inlineData: { mimeType: "image/jpeg", data: clip.image } } }],
        parameters: { aspectRatio: "9:16", durationSeconds: clip.quality === "1080p" ? 8 : clip.seconds, resolution: clip.quality, personGeneration: "allow_adult" },
      },
    }),
    startedId: (reply) => text(reply.name),
    poll: (id, key) => ({ url: `https://generativelanguage.googleapis.com/v1beta/${id}`, headers: { "x-goog-api-key": key } }),
    read: (reply) => (reply.done !== true ? { state: "working" } : reply.error ? failed(get(reply, "error", "message")) : finished(get(reply, "response", "generateVideoResponse", "generatedSamples", 0, "video", "uri"))),
    hosts: ["googleapis.com"],
    keyed: true,
  },
  xai: {
    label: "xAI Grok Imagine",
    keyName: "XAI_API_KEY",
    docs: "https://docs.x.ai/developers/models/grok-imagine-video-1.5-lite",
    models: {
      "grok-imagine-video-1.5-lite": { label: "Imagine 1.5 Lite", usdPerSecond: { "720p": 0.03, "1080p": 0.14 }, seconds: range(5, 15) },
      "grok-imagine-video-1.5": { label: "Imagine 1.5", usdPerSecond: { "720p": 0.14, "1080p": 0.25 }, seconds: range(5, 15) },
    },
    start: (clip, key) => ({
      url: "https://api.x.ai/v1/videos/generations",
      headers: bearer(key),
      body: { model: clip.model, prompt: clip.prompt, image: { url: uri(clip.image) }, duration: clip.seconds, resolution: clip.quality, aspect_ratio: "9:16" },
    }),
    startedId: (reply) => text(reply.request_id),
    poll: (id, key) => ({ url: `https://api.x.ai/v1/videos/${encodeURIComponent(id)}`, headers: bearer(key) }),
    read: (reply) => (reply.status === "done" ? finished(get(reply, "video", "url")) : reply.status === "failed" || reply.status === "expired" ? failed(get(reply, "error", "message")) : { state: "working" }),
    hosts: ["x.ai", "grok.com"],
  },
};

/** The clip to buy for a scene, and its price. Throws when the provider can't make it. */
export function clipPlan(provider: Exclude<ReelProvider, "photo">, model: string | null, quality: "720p" | "1080p", sceneSeconds: number) {
  const { models } = REEL_PROVIDERS[provider];
  const id = model && models[model] ? model : Object.keys(models)[0]!;
  const chosen = models[id]!;
  // Never pay for a quality the model doesn't sell.
  const sold = chosen.usdPerSecond[quality] !== undefined ? quality : "720p";
  const seconds = sold === "1080p" && provider === "veo" ? 8 : chosen.seconds.find((length) => length >= sceneSeconds);
  if (!seconds) throw new Error(`${chosen.label} can't make a clip of ${sceneSeconds} seconds.`);
  return { model: id, quality: sold, seconds, usd: seconds * chosen.usdPerSecond[sold]! } as const;
}
