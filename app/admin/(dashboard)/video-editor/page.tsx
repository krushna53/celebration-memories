import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/services/admin-auth";
import { resolveAdminEvent } from "@/lib/admin-event";
import { shouldRedirectOrganizerAway, shouldRedirectSessionOrganizerAway } from "@/lib/admin-roles";
import { listVideoEditorMediaLibrary, listVideoEditJobs } from "@/services/video-editor";
import { videoAllowance } from "@/services/video-tokens";
import { VideoEditorClientBoundary } from "@/features/admin/video-editor/video-editor-client-boundary";
import { NoEventState } from "@/features/admin/components/no-event-state";

export const dynamic = "force-dynamic";

/**
 * A second, separate Shotstack-powered admin page alongside "Slideshow
 * Video" (/admin/slideshow, which auto-arranges photos with no manual
 * control) — this one embeds the actual @shotstack/shotstack-studio
 * timeline editor so a client can hand-build an Instagram-Reels-style
 * edit from every photo/video the event has (Gallery, Timeline, Memory
 * Wall) plus their own custom uploads, then render a real MP4 and
 * optionally set it live on the Big Screen Display.
 *
 * Available to owner and client roles (see lib/admin-roles.ts); hosts use
 * the event's included videos (events.video_editor_generation_limit), then
 * video tokens (services/video-tokens.ts), the same as Slideshow Video.
 */
export default async function AdminVideoEditorPage() {
  const admin = await getCurrentAdmin();
  if (admin && shouldRedirectSessionOrganizerAway(admin.role)) redirect("/admin/my-sessions");
  if (admin && shouldRedirectOrganizerAway(admin.role)) redirect("/admin/invitees");
  const event = admin ? await resolveAdminEvent(admin) : null;
  if (!admin || !event) {
    return <NoEventState />;
  }

  const allowance = admin.role === "client" ? await videoAllowance(event.id, "video_edit", admin.id) : null;
  const [mediaLibrary, jobs] = await Promise.all([
    listVideoEditorMediaLibrary(event.id),
    listVideoEditJobs(event.id),
  ]);

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">Video Editor</h1>
      <p className="mt-1 text-sm text-navy-700/60">
        Build a custom video by hand from this event&rsquo;s photos and videos, or upload your own footage — trim,
        reorder, add music, then render a real MP4 you can download or set as the Big Screen Display video.
      </p>

      <div className="mt-6">
        <VideoEditorClientBoundary
          eventId={event.id}
          initialMediaLibrary={mediaLibrary}
          initialJobs={jobs}
          allowance={allowance}
        />
      </div>
    </div>
  );
}
