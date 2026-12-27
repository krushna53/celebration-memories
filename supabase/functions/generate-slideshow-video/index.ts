import { eventClientId, isDraftJob } from "../_shared/event-member.ts";
import { chargeForVideo, editSeconds, friendlyRenderError } from "../_shared/video-charge.ts";
// Supabase Edge Function — submits a Slideshow Video render request to
// Shotstack (https://shotstack.io), an external video-editing API.
//
// This is the "start" half of a two-function, poll-based flow — see
// supabase/functions/slideshow-video-status/index.ts for the other half,
// and the README's "Slideshow Video" section for the full design
// rationale (in short: Shotstack renders are asynchronous, so unlike
// AI Image this can't be a single synchronous request/response — this
// function only submits the render and returns Shotstack's render id;
// the browser then polls slideshow-video-status until it's done).
//
// The `slideshow_video_jobs` row is created up front by the Next.js
// Server Action (startSlideshowVideoAction in
// features/admin/slideshow/actions.ts). Included videos and tokens are
// taken here (chargeForVideo), because only this function knows how long
// the video really is. Drafts without an account have their own cap in
// features/start/actions/slideshow.ts. This function picks up
// that job by id, builds the Shotstack JSON timeline from the photos/
// captions/audio the browser sends, submits it, and records the
// resulting Shotstack render id on the job row.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

import { buildSlideshowEdit, MAX_SLIDES, type SlideshowEditInput } from "./edit.ts";

interface RequestBody extends SlideshowEditInput {
  jobId: string;
  eventId: string;
}

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  let body: RequestBody;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ success: false, error: "Invalid request body" }, 400);
  }

  const { jobId, eventId, slides, secondsPerPhoto, audioUrl, showCaptions, theme, format } = body;
  if (!jobId || !eventId || !Array.isArray(slides) || slides.length === 0) {
    return jsonResponse({ success: false, error: "Missing jobId, eventId, or slides" }, 400);
  }

  if (slides.length > MAX_SLIDES) {
    return jsonResponse({ success: false, error: `Please choose ${MAX_SLIDES} photos or fewer.` }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const shotstackKey = Deno.env.get("SHOTSTACK_API_KEY");
  // "v1" (production, no watermark) by default. Set to "stage" while
  // testing with a free sandbox API key — see the README for how to get
  // one and which key goes with which environment.
  const shotstackEnv = Deno.env.get("SHOTSTACK_ENV") || "v1";

  if (!supabaseUrl || !serviceRoleKey || !shotstackKey) {
    console.error("generate-slideshow-video: missing required environment variables");
    return jsonResponse({ success: false, error: "Not configured" }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const { data: job, error: lookupError } = await supabase
    .from("slideshow_video_jobs")
    .select("status, event_id, admin_id")
    .eq("id", jobId)
    .maybeSingle<{ status: string; event_id: string; admin_id: string | null }>();

  if (lookupError) {
    console.error(`generate-slideshow-video: lookup failed for job ${jobId}:`, lookupError.message);
    return jsonResponse({ success: false, error: "Lookup failed" }, 500);
  }
  if (!job) {
    return jsonResponse({ success: false, error: "Job not found" }, 404);
  }
  const hostId = await eventClientId(req, job.event_id);
  if (!hostId && !await isDraftJob(job)) return jsonResponse({ success: false, error: "Event team access required" }, 403);
  if (job.event_id !== eventId) {
    return jsonResponse({ success: false, error: "Job/event mismatch" }, 400);
  }
  if (job.status !== "queued") {
    return jsonResponse({ success: false, error: "Job already submitted" }, 409);
  }

  async function fail(message: string) {
    console.error(`generate-slideshow-video: job ${jobId} failed: ${message}`);
    await supabase
      .from("slideshow_video_jobs")
      .update({ status: "error", error_message: message.slice(0, 2000), updated_at: new Date().toISOString() })
      .eq("id", jobId);
    return jsonResponse({ success: false, error: friendlyRenderError(message) }, 502);
  }

  const edit = buildSlideshowEdit({ slides, secondsPerPhoto, audioUrl, showCaptions, theme, format });

  if (hostId) {
    const refused = await chargeForVideo(supabase, { kind: "slideshow", jobId, eventId, adminId: hostId, seconds: editSeconds(edit) });
    if (refused) return jsonResponse({ success: false, error: refused.error }, refused.status);
  } else {
    // Made before sign-up: free, but limited per draft event.
    const { data: claimed, error: claimError } = await supabase.rpc("claim_draft_slideshow", { p_job: jobId });
    if (claimError) {
      console.error(`generate-slideshow-video: claim failed for job ${jobId}:`, claimError.message);
      return jsonResponse({ success: false, error: "Couldn't start the video. Please try again." }, 500);
    }
    if (!claimed) return jsonResponse({ success: false, error: "You've used the free slideshow videos for this event. Create your account to make more." }, 429);
  }

  let shotstackId: string;
  try {
    const res = await fetch(`https://api.shotstack.io/edit/${shotstackEnv}/render`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": shotstackKey },
      body: JSON.stringify(edit),
    });
    const payload = await res.json();
    if (!res.ok || !payload?.response?.id) {
      const message = payload?.message || payload?.response?.message || `Shotstack returned ${res.status}`;
      return await fail(`Shotstack rejected the render request: ${message}`);
    }
    shotstackId = payload.response.id;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error contacting Shotstack.";
    return await fail(`Failed to submit render to Shotstack: ${message}`);
  }

  await supabase
    .from("slideshow_video_jobs")
    .update({ status: "rendering", shotstack_render_id: shotstackId, updated_at: new Date().toISOString() })
    .eq("id", jobId);

  return jsonResponse({ success: true, jobId, shotstackRenderId: shotstackId }, 200);
});
