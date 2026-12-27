import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

/** The parts of a Shotstack edit that decide how long the video is. */
interface TimedEdit {
  timeline?: { tracks?: { clips?: { start?: unknown; length?: unknown }[] }[] };
}

/** Length of a Shotstack edit in seconds; null when a clip uses "auto"/"end" timing, which only Shotstack can work out. */
export function editSeconds(edit: unknown): number | null {
  let end = 0;
  for (const track of (edit as TimedEdit)?.timeline?.tracks ?? []) {
    for (const clip of track.clips ?? []) {
      if (typeof clip.start !== "number" || typeof clip.length !== "number") return null;
      end = Math.max(end, clip.start + clip.length);
    }
  }
  return end;
}

/**
 * Takes one included video or tokens for a render, before it is sent to
 * Shotstack. Returns why it can't go ahead, or null when it can. Setting the
 * job's status to 'error' gives the charge back (database trigger).
 */
export async function chargeForVideo(
  db: SupabaseClient,
  input: { kind: "slideshow" | "video_edit"; jobId: string; eventId: string; adminId: string; seconds: number | null },
): Promise<{ error: string; status: number } | null> {
  const { data, error } = await db.rpc("start_video_charge", {
    p_kind: input.kind, p_ref: input.jobId, p_event: input.eventId, p_admin: input.adminId, p_seconds: input.seconds,
  });
  if (error) {
    console.error(`start_video_charge failed for ${input.kind} ${input.jobId}:`, error.message);
    return { error: "Couldn't start the video. Please try again.", status: 500 };
  }
  const charge = data as { status: string; tokens: number; balance?: number | null };
  switch (charge.status) {
    case "free":
    case "paid":
      return null;
    case "duplicate":
      return { error: "This video has already been sent for rendering.", status: 409 };
    case "unknown_length":
      return { error: "A clip in this video has an automatic length, so we can't work out the tokens. Drag the end of each clip to set its length, then render again.", status: 400 };
    default:
      return { error: `This video needs ${charge.tokens} token${charge.tokens === 1 ? "" : "s"} and you have ${charge.balance ?? 0}. Buy tokens under Video Tokens, then try again.`, status: 402 };
  }
}

/** Shotstack's own words about our account mean nothing to a host. Same wording as lib/video-tokens.ts. */
export function friendlyRenderError(message: string): string {
  return /payment required|insufficient credit/i.test(message)
    ? "Video making is paused on our side right now. Nothing was used from your videos or tokens. Please try again later."
    : message;
}
