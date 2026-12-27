import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Renders a draft has already sent to the paid renderer, finished or still
 * running. Used for the account-free /start limit: counting only finished ones
 * would let someone start many at once before the first completes.
 */
export async function countSubmittedSlideshowRenders(eventId: string): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("slideshow_video_jobs")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .in("status", ["rendering", "done"]);
  if (error) throw new Error(`Failed to count slideshow renders: ${error.message}`);
  return count ?? 0;
}

/**
 * Not called from Next.js — the slideshow-video-status Edge Function
 * does this insert itself, inline, once a render finishes successfully
 * (Deno can't import this server-only Next.js module). Kept here as the
 * documented, mirrored equivalent, same as
 * ai-image-generations.ts's recordAiImageGeneration.
 */
export async function recordSlideshowVideoGeneration(params: {
  eventId: string;
  adminId: string;
}): Promise<void> {
  const { error } = await supabaseAdmin().from("slideshow_video_generations").insert({
    event_id: params.eventId,
    admin_id: params.adminId,
  });

  if (error) {
    console.error("recordSlideshowVideoGeneration failed:", error.message);
  }
}
