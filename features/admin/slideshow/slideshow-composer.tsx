"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, Download, Film, ImagePlus, Loader2, Music, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useSlideshowVideoJob, type SlideshowFormat } from "@/hooks/use-slideshow-video-job";
import { requestSlideshowMusicUploadUrlAction, startSlideshowVideoAction } from "@/features/admin/slideshow/actions";
import { confirmShareVideoUploadAction, type AdminActionResult } from "@/features/admin/event-settings/actions";
import { canRenderVideo, VideoAllowanceNote } from "@/features/admin/video-tokens/video-allowance-note";
import type { VideoAllowance } from "@/lib/video-tokens";
import type { SlideSource } from "@/types/content";

/** See AiImageActions's doc comment — same override pattern for the self-serve wizard. */
export interface SlideshowActions {
  start: typeof startSlideshowVideoAction;
  requestMusicUpload: typeof requestSlideshowMusicUploadUrlAction;
  useAsShareVideo: (eventId: string, path: string) => Promise<AdminActionResult>;
}

const DEFAULT_ACTIONS: SlideshowActions = {
  start: startSlideshowVideoAction,
  requestMusicUpload: requestSlideshowMusicUploadUrlAction,
  useAsShareVideo: confirmShareVideoUploadAction,
};

interface SlideshowComposerProps {
  eventId: string;
  slides: SlideSource[];
  /** Included videos and tokens left; null for drafts without an account and the platform owner. */
  allowance: VideoAllowance | null;
  theme: { primaryColor: string; secondaryColor: string; fontFamily: string };
  actions?: SlideshowActions;
  /** See ai-image-generator.tsx's matching prop for why the wizard needs this. */
  anonAuthKey?: string;
  /** See useSlideshowVideoJob's matching parameter. */
  initialVideoUrl?: string | null;
  renderingJobId?: string | null;
}

/** Off until a real vertical render has been checked; the renderer already supports it. Publish /wedding-reel-maker with it. */
const VERTICAL_ENABLED = false;

const FORMATS: { value: SlideshowFormat; label: string; hint: string; shape: string }[] = [
  { value: "landscape", label: "Landscape (16:9)", hint: "TV, big screen, YouTube", shape: "h-5 w-9" },
  { value: "vertical", label: "Vertical (9:16)", hint: "Reels, WhatsApp Status", shape: "h-9 w-5" },
];

/** Width / height of a photo the page has already loaded; null if it can't be read, which the renderer handles. */
function measureAspect(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const giveUp = setTimeout(() => resolve(null), 8000);
    const finish = (aspect: number | null) => {
      clearTimeout(giveUp);
      resolve(aspect);
    };
    img.onload = () => finish(img.naturalHeight ? img.naturalWidth / img.naturalHeight : null);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

const STATUS_LABEL: Record<string, string> = {
  starting: "Starting...",
  processing: "Rendering — this can take a minute or two...",
};

export function SlideshowComposer({
  eventId,
  slides,
  allowance,
  theme,
  actions = DEFAULT_ACTIONS,
  anonAuthKey,
  initialVideoUrl = null,
  renderingJobId = null,
}: SlideshowComposerProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(slides.slice(0, 8).map((p) => p.id));
  const [secondsPerPhoto, setSecondsPerPhoto] = useState(3);
  const [format, setFormat] = useState<SlideshowFormat>("landscape");
  const [showCaptions, setShowCaptions] = useState(true);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUploading, setAudioUploading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [savedAsPreview, setSavedAsPreview] = useState(false);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const { status, error, videoUrl, generate, cancel, reset } = useSlideshowVideoJob(
    actions.start,
    anonAuthKey,
    initialVideoUrl,
    renderingJobId,
  );

  // Rendering, finishing and failing all change what's left.
  const router = useRouter();
  const hasAllowance = allowance !== null;
  useEffect(() => {
    if (hasAllowance && (status === "processing" || status === "done" || status === "error")) router.refresh();
  }, [status, hasAllowance, router]);

  const selectedSlides = selectedIds
    .map((id) => slides.find((p) => p.id === id))
    .filter((p): p is SlideSource => Boolean(p));

  // Photos crossfade, so each one after the first adds less than its full time (same overlap as the renderer's edit.ts).
  const totalSeconds = selectedIds.length
    ? Math.round(secondsPerPhoto + (selectedIds.length - 1) * (secondsPerPhoto - Math.min(1, secondsPerPhoto / 3)))
    : 0;
  const atLimit = !canRenderVideo(allowance, totalSeconds);

  function toggle(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function move(id: string, dir: -1 | 1) {
    setSelectedIds((prev) => {
      const index = prev.indexOf(id);
      const next = index + dir;
      if (index === -1 || next < 0 || next >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[next]] = [copy[next]!, copy[index]!];
      return copy;
    });
  }

  async function handleAudioPick(file: File | null) {
    setAudioError(null);
    setAudioFile(file);
  }

  async function handleGenerate() {
    setSavedAsPreview(false);

    let audioUrl: string | null = null;
    if (audioFile) {
      setAudioUploading(true);
      setAudioError(null);
      try {
        const signed = await actions.requestMusicUpload(
          eventId,
          audioFile.name,
          audioFile.type,
          audioFile.size,
        );
        if (!signed.success) throw new Error(signed.error);

        const { bucket, path, token } = signed.data;
        const { error: uploadError } = await supabaseBrowser().storage.from(bucket).uploadToSignedUrl(path, token, audioFile);
        if (uploadError) throw new Error(uploadError.message);

        audioUrl = signed.data.viewUrl;
      } catch (err) {
        setAudioUploading(false);
        setAudioError(err instanceof Error ? err.message : "Failed to upload audio.");
        return;
      }
      setAudioUploading(false);
    }

    const aspects = format === "vertical" ? await Promise.all(selectedSlides.map((s) => measureAspect(s.url))) : [];

    await generate({
      eventId,
      slides: selectedSlides.map((s, i) => ({
        url: s.url,
        captionTitle: s.captionTitle,
        captionSubtitle: s.captionSubtitle,
        aspect: aspects[i] ?? null,
      })),
      secondsPerPhoto,
      audioUrl,
      showCaptions,
      format,
      theme,
    });
  }

  async function handleUseAsShareVideo(path: string) {
    setAudioError(null);
    // The Link Preview Video is fetched synchronously by crawlers with
    // tight timeouts (see createSignedShareVideoUpload's doc comment) —
    // that 20MB ceiling is only enforced on the browser-upload path, so
    // check it here too before saving a render that came from this
    // longer-video-capable flow instead.
    if (videoUrl) {
      try {
        const head = await fetch(videoUrl, { method: "HEAD" });
        const size = Number(head.headers.get("content-length") || 0);
        if (size > 20 * 1024 * 1024) {
          setAudioError(
            "This video is over 20MB, too large for a reliable Link Preview Video — try fewer photos or fewer seconds per photo.",
          );
          return;
        }
      } catch {
        // If the size check itself fails, fall through and let the save proceed.
      }
    }
    const outcome = await actions.useAsShareVideo(eventId, path);
    if (outcome.success) {
      setSavedAsPreview(true);
    } else {
      setAudioError(outcome.error);
    }
  }

  const busy = status === "starting" || status === "processing" || audioUploading;
  const resultPath = videoUrl ? new URL(videoUrl).pathname.split("/gallery/")[1] ?? null : null;

  if (slides.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-navy-950/15 bg-white p-8 text-center">
        <Film className="mx-auto text-navy-700/30" size={28} />
        <h3 className="mt-3 font-display text-lg text-navy-950">No photos yet</h3>
        <p className="mx-auto mt-2 max-w-md text-sm text-navy-700/60">
          Add some photos in Gallery, or attach a photo to a Timeline milestone, then come
          back here to turn them into a slideshow video.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="grid gap-5">
        <section className="rounded-xl border border-navy-950/10 bg-white p-4">
          <h2 className="font-display text-lg text-navy-950">1. Pick &amp; order photos</h2>
          <p className="mt-1 text-xs text-navy-700/50">
            {selectedIds.length} of {slides.length} selected — reorder with the arrows.
          </p>
          <div className="mt-3 grid max-h-[420px] gap-2 overflow-y-auto pr-1">
            {selectedIds.map((id, i) => {
              const photo = slides.find((p) => p.id === id);
              if (!photo) return null;
              return (
                <div
                  key={id}
                  className="flex items-center gap-3 rounded-lg border border-navy-950/10 bg-navy-950/[0.02] p-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt={photo.caption ?? ""} className="h-14 w-14 shrink-0 rounded-md object-cover" />
                  <div className="flex-1 truncate text-xs text-navy-700/70">{photo.caption ?? "Untitled"}</div>
                  <button
                    type="button"
                    onClick={() => move(id, -1)}
                    disabled={i === 0}
                    className="rounded p-1 text-navy-700/50 hover:bg-navy-950/5 disabled:opacity-30"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(id, 1)}
                    disabled={i === selectedIds.length - 1}
                    className="rounded p-1 text-navy-700/50 hover:bg-navy-950/5 disabled:opacity-30"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggle(id)}
                    className="rounded p-1 text-navy-700/50 hover:bg-red-50 hover:text-red-600"
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-navy-950/5 pt-3">
            {slides
              .filter((p) => !selectedIds.includes(p.id))
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p.id)}
                  className="relative"
                  title="Add to slideshow"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={p.caption ?? ""} className="h-12 w-12 rounded-md object-cover opacity-50 hover:opacity-100" />
                </button>
              ))}
          </div>
        </section>

        <section className="rounded-xl border border-navy-950/10 bg-white p-4">
          <h2 className="font-display text-lg text-navy-950">2. {VERTICAL_ENABLED ? "Shape, timing" : "Timing"}, captions &amp; music</h2>
          <div className="mt-3 grid gap-4">
            {VERTICAL_ENABLED ? (
            <fieldset>
              <legend className="text-xs font-medium uppercase tracking-[0.15em] text-navy-700/70">Video shape</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {FORMATS.map((option) => (
                  <label
                    key={option.value}
                    className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-navy-950/15 px-3 py-2 has-[:checked]:bg-gold-500/10 has-[:checked]:ring-2 has-[:checked]:ring-navy-950 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-navy-950"
                  >
                    <input
                      type="radio"
                      name="slideshow-format"
                      value={option.value}
                      checked={format === option.value}
                      onChange={() => setFormat(option.value)}
                      className="sr-only"
                    />
                    <span className="flex w-9 shrink-0 justify-center" aria-hidden="true">
                      <span className={`rounded-sm bg-navy-950/50 ${option.shape}`} />
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-navy-950">{option.label}</span>
                      <span className="block text-xs text-navy-700/70">{option.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
              {format === "vertical" ? (
                <p className="mt-2 text-xs text-navy-700/70">
                  Upright photos fill the screen. Wide photos are shown whole, on a blurred background.
                </p>
              ) : null}
            </fieldset>
            ) : null}
            <div>
              <label className="text-xs font-medium uppercase tracking-[0.15em] text-navy-700/70">
                Seconds per photo
              </label>
              <input
                type="range"
                min={1.5}
                max={6}
                step={0.5}
                value={secondsPerPhoto}
                onChange={(e) => setSecondsPerPhoto(Number(e.target.value))}
                className="mt-2 w-full"
              />
              <p className="text-xs text-navy-700/50">
                {secondsPerPhoto}s each · total ~{totalSeconds}s
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm text-navy-950">
              <input
                type="checkbox"
                checked={showCaptions}
                onChange={(e) => setShowCaptions(e.target.checked)}
                className="h-4 w-4 rounded border-navy-950/20"
              />
              Show captions on Timeline slides
            </label>
            <p className="-mt-2 text-xs text-navy-700/50">
              Adds a caption bar with the milestone&rsquo;s title and period (or a Gallery
              photo&rsquo;s caption) at the bottom of that slide, styled with your event&rsquo;s
              theme colors.
            </p>
            <div>
              <label className="text-xs font-medium uppercase tracking-[0.15em] text-navy-700/70">
                Background music (optional)
              </label>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/webm"
                className="hidden"
                onChange={(e) => handleAudioPick(e.target.files?.[0] ?? null)}
              />
              {audioFile ? (
                <div className="mt-1.5 flex items-center justify-between rounded-lg border border-navy-950/10 px-3 py-2 text-sm">
                  <span className="flex items-center gap-1.5 truncate text-navy-950">
                    <Music size={14} /> {audioFile.name}
                  </span>
                  <button type="button" onClick={() => handleAudioPick(null)} className="text-navy-700/50 hover:text-red-600">
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <Button type="button" variant="outline" size="sm" className="mt-1.5" onClick={() => audioInputRef.current?.click()}>
                  <Music size={14} /> Add audio track
                </Button>
              )}
              <p className="mt-1.5 text-xs text-navy-700/50">
                Only use music you have the rights to use — this doesn&rsquo;t check licensing for you.
                Uploaded to your event&rsquo;s Storage so the render service can use it (25MB limit).
              </p>
              {audioError ? <p className="mt-1 text-xs text-red-600">{audioError}</p> : null}
            </div>
          </div>
        </section>

        <Button
          size="lg"
          disabled={busy || selectedIds.length === 0 || atLimit}
          onClick={handleGenerate}
          className="w-full sm:w-auto"
        >
          {busy ? (
            <>
              <Loader2 className="animate-spin" size={16} />
              {audioUploading ? "Uploading audio..." : STATUS_LABEL[status] ?? "Working..."}
            </>
          ) : (
            <>
              <Film size={16} /> Generate Video
            </>
          )}
        </Button>
        {busy && status === "processing" ? (
          <button type="button" onClick={cancel} className="text-left text-xs text-navy-700/50 underline underline-offset-2">
            Stop waiting (the video keeps rendering)
          </button>
        ) : null}
        {allowance ? <VideoAllowanceNote allowance={allowance} seconds={totalSeconds} /> : null}
        {/*
          Surfaced here too (not just up by the audio picker) — if the
          background-music re-upload fails, handleGenerate returns
          before ever calling generate(), so the button just silently
          reverts to "Generate Video" with no visible change near
          itself. A host looking at the button after clicking it
          (rather than scrolling back up to the audio field) would see
          nothing happen at all and reasonably conclude the button is
          broken/unresponsive. Showing the same message right here
          closes that gap.
        */}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {!error && audioError ? (
          <p className="text-sm text-red-600">Couldn&rsquo;t generate: {audioError}</p>
        ) : null}
      </div>

      <div>
        <section className="sticky top-6 rounded-xl border border-navy-950/10 bg-white p-4">
          <h2 className="font-display text-lg text-navy-950">Preview</h2>
          {/* A finished video keeps its own shape, whatever is selected on the left. */}
          <div
            className={`mt-3 flex items-center justify-center overflow-hidden rounded-lg bg-navy-950 ${
              videoUrl ? "min-h-48" : format === "vertical" ? "mx-auto aspect-[9/16] max-h-[60vh]" : "aspect-video"
            }`}
          >
            {videoUrl ? (
              <video src={videoUrl} controls playsInline className="max-h-[70vh] w-full object-contain" />
            ) : (
              <p className="px-4 text-center text-sm text-white/40">
                {busy ? "Rendering..." : "Your video will appear here once generated."}
              </p>
            )}
          </div>
          {videoUrl ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild size="sm">
                <a href={videoUrl} download="slideshow.mp4">
                  <Download size={14} /> Download
                </a>
              </Button>
              {resultPath ? (
                <Button variant="outline" size="sm" onClick={() => handleUseAsShareVideo(resultPath)}>
                  {savedAsPreview ? <Check size={14} /> : <ImagePlus size={14} />}
                  Use as Link Preview Video
                </Button>
              ) : null}
              <Button variant="outline" size="sm" onClick={reset}>
                Start over
              </Button>
            </div>
          ) : null}
          {savedAsPreview ? (
            <p className="mt-2 text-xs text-green-700">Saved as your Link Preview Video.</p>
          ) : null}
          <p className="mt-3 text-xs leading-relaxed text-navy-700/50">
            Rendered server-side as a real <code className="rounded bg-navy-950/5 px-1 py-0.5">.mp4</code> —
            plays everywhere, including as the Event Settings{" "}
            <strong>Link Preview Video</strong> (up to 20MB) with no conversion step needed.
          </p>
        </section>
      </div>
    </div>
  );
}
