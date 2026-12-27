"use server";

import { requireAdminForEvent } from "@/services/admin-auth";
import { createSlideshowVideoJob } from "@/services/slideshow-video-jobs";
import { createSignedSlideshowMusicUpload, UploadValidationError } from "@/services/uploads";

export type StartSlideshowVideoResult =
  | { success: true; jobId: string }
  | { success: false; error: string };

/**
 * The event's included videos (events.slideshow_video_generation_limit) and
 * then the host's video tokens pay for renders. Both are taken by the
 * generate-slideshow-video Edge Function, which knows the real length —
 * see services/video-tokens.ts.
 *
 * This ONLY creates a queued job row — the actual render is submitted to
 * Shotstack by the generate-slideshow-video Edge Function, called
 * directly by the browser right after this action returns a jobId (see
 * handleGenerate in slideshow-composer.tsx). Unlike AI Image, the
 * browser can't just await one call and get the finished video back:
 * Shotstack renders are asynchronous by design (the submit call returns
 * almost immediately with a render id; the render itself typically
 * takes anywhere from ~10s to a couple of minutes to finish). So the
 * browser polls the slideshow-video-status Edge Function every few
 * seconds after submitting, until that function reports the job done or
 * errored. See the README's "Slideshow Video" section for the full flow
 * and why this two-function, poll-based design was chosen over trying to
 * force it into one synchronous call like AI Image.
 */
export async function startSlideshowVideoAction(eventId: string): Promise<StartSlideshowVideoResult> {
  let admin;
  try {
    admin = await requireAdminForEvent(eventId);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Not authorized." };
  }

  try {
    const jobId = await createSlideshowVideoJob({ eventId, adminId: admin.id });
    return { success: true, jobId };
  } catch (err) {
    console.error("startSlideshowVideoAction: failed to create job row:", err);
    return { success: false, error: "Something went wrong starting the render. Please try again." };
  }
}

export type RequestSlideshowMusicUploadResult =
  | { success: true; data: { bucket: string; path: string; token: string; signedUrl: string; viewUrl: string } }
  | { success: false; error: string };

/** Issues a signed upload URL for an optional background-music file — see createSignedSlideshowMusicUpload. */
export async function requestSlideshowMusicUploadUrlAction(
  eventId: string,
  fileName: string,
  contentType: string,
  fileSize: number,
): Promise<RequestSlideshowMusicUploadResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Not authorized." };
  }

  try {
    const upload = await createSignedSlideshowMusicUpload({ eventId, fileName, contentType, fileSize });
    return { success: true, data: upload };
  } catch (err) {
    if (err instanceof UploadValidationError) return { success: false, error: err.message };
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}
