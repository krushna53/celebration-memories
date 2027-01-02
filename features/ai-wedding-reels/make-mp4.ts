import { drawReel, loadReelFonts, REEL_HEIGHT, REEL_WIDTH, secondsOf, type ReelFrame } from "@/features/ai-wedding-reels/draw-reel";
import { activeScenes, REEL_FPS, reelMusic, SCENE_LENGTH, SCENE_STEP, type Reel, type ReelDetails } from "@/lib/ai-wedding-reels";

/** A problem the customer can read and act on. */
export class ReelExportError extends Error {
  override name = "ReelExportError";
}

/** Keeps the 21-second reels under WhatsApp's 16 MB. */
const BITRATE = 4_500_000;

const TRY_ANOTHER = "This browser can't make the video. Please open this same link in an up-to-date Chrome, Edge or Safari.";

async function download(url: string): Promise<Blob> {
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) throw new ReelExportError("Part of the reel couldn't load. Please check your connection and try again.");
  return response.blob();
}

/**
 * Makes the finished MP4 in the browser, frame by frame, with the same drawing
 * code as the preview. The music is copied in without re-encoding, because
 * some phones can encode video but not sound.
 */
export async function makeReelMp4(reel: Reel, details: ReelDetails, onProgress: (done: number) => void, signal: AbortSignal): Promise<Blob> {
  const mb = await import("mediabunny");
  const size = { width: REEL_WIDTH, height: REEL_HEIGHT };
  if (typeof VideoDecoder === "undefined" || !(await mb.canEncodeVideo("avc", { ...size, bitrate: BITRATE }))) throw new ReelExportError(TRY_ANOTHER);

  const scenes = activeScenes(reel, details);
  const seconds = secondsOf(reel, details);
  const [, music] = await Promise.all([loadReelFonts(), details.music ? download(reelMusic(scenes.length)) : null]);

  const canvas = Object.assign(document.createElement("canvas"), size);
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
  const video = new mb.CanvasSource(canvas, { codec: "avc", bitrate: BITRATE, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: REEL_FPS });
  const song = music ? await new mb.Input({ source: new mb.BlobSource(music), formats: mb.ALL_FORMATS }).getPrimaryAudioTrack() : null;
  const sound = song ? new mb.EncodedAudioPacketSource("aac") : null;
  if (sound) output.addAudioTrack(sound);

  type Clip = { frames: AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas }, void, unknown>; now: ReelFrame | null };
  const clips = new Map<number, Clip>();
  const close = async (index: number) => {
    await clips.get(index)?.frames.return();
    clips.delete(index);
  };
  const open = async (index: number): Promise<Clip> => {
    const scene = scenes[index];
    const track = scene && await new mb.Input({ source: new mb.BlobSource(await download(`/ai-wedding-reels/${scene.id}.mp4`)), formats: mb.ALL_FORMATS }).getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new ReelExportError(TRY_ANOTHER);
    const clip: Clip = { frames: new mb.CanvasSink(track, { poolSize: 1 }).canvases(0, SCENE_LENGTH + 0.5), now: null };
    clips.set(index, clip);
    return clip;
  };

  await output.start();
  try {
    if (song && sound) {
      const decoderConfig = (await song.getDecoderConfig()) ?? undefined;
      for await (const packet of new mb.EncodedPacketSink(song).packets()) await sound.add(packet, { decoderConfig });
      sound.close();
    }
    const total = seconds * REEL_FPS;
    for (let f = 0; f < total; f++) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const t = f / REEL_FPS;
      for (let i = 0; i < scenes.length; i++) {
        const local = t - i * SCENE_STEP;
        if (local < 0) continue;
        if (local >= SCENE_LENGTH) {
          if (clips.has(i)) await close(i);
          continue;
        }
        const clip = clips.get(i) ?? await open(i);
        // Clips run at the reel's own frame rate, so one frame in is one frame out.
        const next = await clip.frames.next();
        if (!next.done) clip.now = { image: next.value.canvas, width: next.value.canvas.width, height: next.value.canvas.height };
      }
      drawReel(canvas, { reel, details, t, frame: (_, i) => clips.get(i)?.now ?? null, watermark: false });
      await video.add(t, 1 / REEL_FPS);
      if (f % 6 === 0) {
        onProgress(f / total);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    video.close();
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => undefined);
    throw err;
  } finally {
    for (const index of [...clips.keys()]) await close(index).catch(() => undefined);
  }
  const buffer = output.target.buffer;
  if (!buffer) throw new ReelExportError("The video couldn't be finished. Please try again.");
  onProgress(1);
  return new Blob([buffer], { type: "video/mp4" });
}
