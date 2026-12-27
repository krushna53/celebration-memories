"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { supabaseBrowser } from "@/lib/supabase/client";
import { startSlideshowVideoAction, type StartSlideshowVideoResult } from "@/features/admin/slideshow/actions";
import { externalizeMediaLinksAction } from "@/features/media/actions";

export interface SlideshowVideoSlideInput {
  url: string;
  captionTitle: string | null;
  captionSubtitle: string | null;
  /** Photo width / height; lets a vertical video show wide photos whole instead of cropping people out. */
  aspect: number | null;
}

export type SlideshowFormat = "landscape" | "vertical";

export interface SlideshowVideoInput {
  eventId: string;
  slides: SlideshowVideoSlideInput[];
  secondsPerPhoto: number;
  audioUrl: string | null;
  showCaptions: boolean;
  format: SlideshowFormat;
  theme: { primaryColor: string; secondaryColor: string; fontFamily: string };
}

export type SlideshowVideoStatus = "idle" | "starting" | "processing" | "done" | "error";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const POLL_INTERVAL_MS = 4000;
/** ~6 minutes of polling — comfortably more than Shotstack renders for a modest slideshow typically take. */
const MAX_POLLS = 90;

/**
 * Orchestrates the two-step, poll-based Slideshow Video flow — replaces
 * the old useSlideshowRecorder (client-side canvas + MediaRecorder,
 * removed). See supabase/functions/generate-slideshow-video and
 * supabase/functions/slideshow-video-status, and the README's
 * "Slideshow Video" section for the full design and why this can't be
 * one synchronous call the way AI Image's Edge Function is.
 *
 * `startAction` defaults to the real admin action; the self-serve
 * wizard (features/start/) passes a draft-token-gated override, same
 * pattern as AiImageActions. `anonAuthKey` is the Supabase anon key,
 * used as the Edge Functions' Authorization header when there's no
 * admin session (the wizard) — see the matching comment in
 * ai-image-generator.tsx for why that's safe.
 */
export function useSlideshowVideoJob(
  startAction: (eventId: string) => Promise<StartSlideshowVideoResult> = startSlideshowVideoAction,
  anonAuthKey?: string,
  /**
   * The most recently completed render for this event, if any — see
   * getLatestCompletedSlideshowVideoJob in
   * services/slideshow-video-jobs.ts. Without this, `videoUrl` started
   * at null on every mount, so a finished video vanished from the
   * preview the moment the admin left the page, even though the MP4 was
   * still in Storage.
   */
  initialVideoUrl?: string | null,
  /** A render still going from an earlier visit; waiting for it resumes on load. */
  renderingJobId?: string | null,
) {
  const [status, setStatus] = useState<SlideshowVideoStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(initialVideoUrl ?? null);

  const cancelledRef = useRef(false);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = useCallback(() => {
    cancelledRef.current = true;
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    setStatus("idle");
    setError(null);
    setVideoUrl(null);
  }, []);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    setStatus("idle");
  }, []);

  const getAuthHeaders = useCallback(async () => {
    const {
      data: { session },
    } = await supabaseBrowser().auth.getSession();
    const authToken = session?.access_token ?? anonAuthKey;
    return authToken ? { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` } : null;
  }, [anonAuthKey]);

  /** Polls until the render finishes, fails, or the host stops waiting. */
  const waitForJob = useCallback(async (jobId: string, authHeaders: Record<string, string>) => {
    setStatus("processing");

    let polls = 0;
    const poll = async (): Promise<void> => {
      if (cancelledRef.current) return;
      polls += 1;
      if (polls > MAX_POLLS) {
        setStatus("error");
        setError("This is taking longer than expected. Come back to this page in a few minutes to see your video; you don't need to start it again.");
        return;
      }

      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/slideshow-video-status`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ jobId }),
        });
        const outcome: { success: boolean; status?: string; error?: string; resultUrl?: string } = await res.json();

        if (cancelledRef.current) return;

        if (!outcome.success) {
          setStatus("error");
          setError(outcome.error || "Something went wrong checking the render.");
          return;
        }
        if (outcome.status === "done" && outcome.resultUrl) {
          setVideoUrl(outcome.resultUrl);
          setStatus("done");
          return;
        }
        if (outcome.status === "error") {
          setStatus("error");
          setError(outcome.error || "Something went wrong rendering the video.");
          return;
        }
      } catch (err) {
        // A transient network hiccup while polling shouldn't kill the
        // whole job — just try again on the next tick.
        console.error("slideshow video status poll failed:", err);
      }

      pollTimerRef.current = setTimeout(poll, POLL_INTERVAL_MS);
    };

    await poll();
  }, []);

  const generate = useCallback(async (input: SlideshowVideoInput) => {
    cancelledRef.current = false;
    setStatus("starting");
    setError(null);
    setVideoUrl(null);

    const started = await startAction(input.eventId);
    if (!started.success) {
      setStatus("error");
      setError(started.error);
      return;
    }

    // Shotstack fetches every photo itself, so the page's signed /media
    // links are swapped for direct Storage links it can reach.
    const links = await externalizeMediaLinksAction([...input.slides.map((s) => s.url), input.audioUrl]);
    if (!links.success) {
      setStatus("error");
      setError(links.error);
      return;
    }
    const slides = input.slides.map((s, i) => ({ ...s, url: links.data[i] ?? s.url }));
    const audioUrl = links.data[input.slides.length] ?? null;

    const authHeaders = await getAuthHeaders();
    if (!authHeaders) {
      setStatus("error");
      setError("Your session has expired — please sign in again.");
      return;
    }

    try {
      const startRes = await fetch(`${SUPABASE_URL}/functions/v1/generate-slideshow-video`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          jobId: started.jobId,
          eventId: input.eventId,
          slides,
          secondsPerPhoto: input.secondsPerPhoto,
          audioUrl,
          showCaptions: input.showCaptions,
          format: input.format,
          theme: input.theme,
        }),
      });
      const startOutcome: { success: boolean; error?: string } = await startRes.json();
      if (!startOutcome.success) {
        setStatus("error");
        setError(startOutcome.error || "Something went wrong starting the render.");
        return;
      }
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Something went wrong starting the render.");
      return;
    }

    await waitForJob(started.jobId, authHeaders);
  }, [startAction, getAuthHeaders, waitForJob]);

  useEffect(() => {
    if (!renderingJobId) return;
    cancelledRef.current = false;
    void getAuthHeaders().then((headers) => {
      if (headers && !cancelledRef.current) return waitForJob(renderingJobId, headers);
    });
    return () => {
      cancelledRef.current = true;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
    // Only what was rendering when the page opened; a refresh mid-render mustn't start a second wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { status, error, videoUrl, generate, cancel, reset };
}
