import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Check,
  Clapperboard,
  Clock,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Images,
  LayoutDashboard,
  LogOut,
  PenLine,
  Settings,
  Sparkles,
} from "lucide-react";

import { getCurrentAdmin } from "@/services/admin-auth";
import { staffHomeFor } from "@/services/platform-staff";
import { resolveAdminEvent } from "@/lib/admin-event";
import { getDashboardStats } from "@/services/admin-stats";
import { getSetupProgressCounts } from "@/services/admin-setup-progress";
import { getLatestCompletedAiImageJob, getLatestUploadedAiImageJob } from "@/services/ai-image-jobs";
import { getLatestCompletedSlideshowVideoJob } from "@/services/slideshow-video-jobs";
import { listVideoEditJobs } from "@/services/video-editor";
import { getOrCreateMobileAccessCode } from "@/services/admin-mobile-auth";
import { signOutAction } from "@/features/admin/auth-actions";
import { StatCard } from "@/features/admin/components/stat-card";
import { ViewSwitcher } from "@/features/admin/components/view-switcher";
import { QuickShareLinks } from "@/features/admin/simple/quick-share-links";
import { ActiveEventBanner } from "@/features/admin/events/active-event-banner";
import { VisibilityToggle } from "@/features/admin/events/visibility-toggle";
import { NotificationBell } from "@/features/admin/notifications/notification-bell";
import { MobileAccessCard } from "@/features/admin/mobile-access/mobile-access-card";
import { NoEventState } from "@/features/admin/components/no-event-state";
import { getGuidedWeddingInfo } from "@/services/wedding-team";

export const dynamic = "force-dynamic";

/**
 * Alternative minimalist landing for clients who find the full dashboard's
 * ~20 nav tabs overwhelming (see app/admin/(dashboard)/layout.tsx's NAV).
 * Deliberately a standalone route OUTSIDE the (dashboard) route group —
 * same pattern as /admin/login and /admin/register — so it gets its own
 * slim header instead of the full tab bar. Purely additive: doesn't touch
 * CLIENT_ALLOWED_PATHS, the existing nav, or the default post-login
 * landing route (which stays /admin). Big cards here just link out to the
 * existing full pages rather than re-implementing any of their forms.
 */
/**
 * The slim header itself — pulled out so both the normal page and the
 * "no event assigned yet" fallback below render it. It used to live
 * inline in the main return only, so a brand-new client admin whose
 * account isn't linked to an event yet (resolveAdminEvent returns
 * null — e.g. a Google signup that didn't carry link_event_id through
 * the OAuth callback) saw a bare page with no logo, no way back to
 * /admin, and — worse — no Sign Out button at all.
 */
function SimpleHeader() {
  return (
    <header className="border-b border-navy-950/10 bg-navy-950">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Link href="/admin/simple" className="flex items-center gap-2 font-display text-lg text-gold-300">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/everymoment-logo-icon.svg" alt="" aria-hidden="true" className="h-6 w-6 shrink-0" />
          EveryMoment
        </Link>
        <div className="flex items-center gap-4">
          <ViewSwitcher active="simple" />
          <Link
            href="/admin"
            className="hidden items-center gap-1.5 text-sm text-ivory-100/70 hover:text-gold-300 sm:flex"
          >
            <LayoutDashboard size={15} /> Full Dashboard
          </Link>
          <NotificationBell />
          <form action={signOutAction}>
            <button
              type="submit"
              className="tap-target flex items-center gap-1.5 text-sm text-ivory-100/70 hover:text-gold-300"
            >
              <LogOut size={16} /> Sign Out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}

export default async function AdminSimplePage() {
  const admin = await getCurrentAdmin();
  if (!admin) {
    redirect("/login");
  }

  const event = await resolveAdminEvent(admin);
  if (!event) {
    // A client-role admin with no linked event has a real path forward
    // now — the self-serve wizard's account step recognizes an existing
    // signed-in session with no event and offers to link a new draft to
    // it instead of dead-ending here (see
    // app/start/[token]/account/page.tsx). Owner-role never hits this in
    // practice (resolveAdminEvent always resolves an event for the
    // owner) — kept as a dead-end message rather than sent into the
    // self-serve wizard, which is the wrong tool for that edge case.
    if (admin.role === "client") {
      redirect((await staffHomeFor(admin)) ?? "/start");
    }
    return (
      <div className="min-h-screen bg-ivory-100">
        <SimpleHeader />
        <div className="flex min-h-[60vh] items-center justify-center px-4 text-center">
          <NoEventState />
        </div>
      </div>
    );
  }

  const [stats, setupCounts, latestGeneratedAiImage, latestUploadedAiImage, latestSlideshowVideo, videoEditJobs, mobileAccessCode] =
    await Promise.all([
      getDashboardStats(event.id),
      getSetupProgressCounts(event.id),
      getLatestCompletedAiImageJob(event.id),
      getLatestUploadedAiImageJob(event.id),
      getLatestCompletedSlideshowVideoJob(event.id),
      listVideoEditJobs(event.id),
      getOrCreateMobileAccessCode(admin.id),
    ]);

  const actionCards: Array<{
    href: string;
    icon: typeof Settings;
    label: string;
    description: string;
    badge: number | null;
    done: boolean;
    /** Opens in a new tab, rendered as a small link below the card rather than inside its <Link> (a card can't nest another link). Used by Memories to jump straight to the live, Pinterest-style Memory Wall instead of just the moderation queue. */
    secondaryLink?: { label: string; href: string };
  }> = [
    {
      href: "/admin/event-settings",
      icon: Settings,
      label: "Event Settings",
      description: "Date, venue, links, and page sections.",
      badge: null,
      done: Boolean(event.venueName?.trim() && event.venueAddress?.trim()),
    },
    {
      href: "/admin/gallery",
      icon: ImageIcon,
      label: "Gallery",
      description: "Your event photos, organized by category.",
      badge: null,
      done: setupCounts.galleryPhotoCount > 0,
    },
    {
      href: "/admin/timeline",
      icon: Clock,
      label: "Timeline",
      description: "The story, milestone by milestone.",
      badge: null,
      done: setupCounts.timelineMilestoneCount > 0,
    },
    {
      href: "/admin/memories",
      icon: Images,
      label: "Memories",
      description: "Approve photos, videos, audio, and notes from guests.",
      badge: stats.uploads.pendingApproval > 0 ? stats.uploads.pendingApproval : null,
      done: setupCounts.approvedMemoryCount > 0,
      secondaryLink: { label: "View Memory Wall", href: `/events/${event.slug}#memories` },
    },
    {
      href: "/admin/ai-image",
      icon: Sparkles,
      label: "AI Image",
      description: "Generate an invitation image from a text prompt.",
      badge: null,
      done: Boolean(latestGeneratedAiImage || latestUploadedAiImage),
    },
    {
      href: "/admin/slideshow",
      icon: Film,
      label: "Slideshow Video",
      description: "Turn your gallery into a music video.",
      badge: null,
      done: Boolean(latestSlideshowVideo),
    },
    {
      href: "/admin/video-editor",
      icon: Clapperboard,
      label: "Video Editor",
      description: "Hand-edit a video from your photos and clips, then set it for the Big Screen.",
      badge: null,
      done: videoEditJobs.some((j) => j.status === "done"),
    },
  ];

  // A wedding bought from the designs is edited on its own page — the couple's, and its full-access team's.
  const guidedWedding = admin.role === "client" ? await getGuidedWeddingInfo(event.id).catch(() => null) : null;

  const doneCount = actionCards.filter((c) => c.done).length;
  const progressPercent = Math.round((doneCount / actionCards.length) * 100);

  return (
    <div className="min-h-screen bg-ivory-100">
      <SimpleHeader />

      <ActiveEventBanner admin={admin} />

      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="grid gap-8">
          <div>
            <h1 className="font-display text-2xl text-navy-950">{event.honoreeName}</h1>
            <p className="mt-1 text-sm text-navy-700/60">{event.eventTitle}</p>
            {guidedWedding ? (
              <Link
                href={`/account/weddings/${guidedWedding.id}`}
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#70252b] px-4 py-2 text-sm font-medium text-white hover:brightness-110"
              >
                <PenLine size={15} /> Edit Wedding Invitation
              </Link>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatCard label="Coming" value={stats.invitations.coming} />
            <StatCard label="Checked In" value={stats.invitations.checkedIn} />
            <StatCard label="Pending Approval" value={stats.uploads.pendingApproval} />
            <StatCard label="Photos & Videos" value={stats.uploads.photos + stats.uploads.videos} />
          </div>

          <section className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
            <div>
              <h2 className="font-display text-lg text-navy-950">Share This Event</h2>
              <p className="mt-1 text-xs text-navy-700/50">
                Copy a link or send it straight to WhatsApp.
              </p>
            </div>
            <QuickShareLinks
              slug={event.slug}
              hostedBy={event.hostedBy}
              honoreeName={event.honoreeName}
              eventTitle={event.eventTitle}
              publicRsvpEnabled={event.publicRsvpEnabled}
              publicMemoriesEnabled={event.publicMemoriesEnabled}
            />
            <VisibilityToggle eventId={event.id} visibility={event.visibility} variant="full" />
          </section>

          <MobileAccessCard initialCode={mobileAccessCode} />

          <section>
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-lg text-navy-950">What would you like to do?</h2>
              <span className="shrink-0 text-xs font-medium text-navy-700/50">
                {doneCount} of {actionCards.length} set up
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-navy-950/8">
              <div
                className="h-full rounded-full bg-gold-500 transition-all duration-500 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {actionCards.map(({ href, icon: Icon, label, description, badge, done, secondaryLink }) => (
                <div key={href} className="grid gap-1.5">
                  <Link
                    href={href}
                    className="group flex items-start gap-3 rounded-xl border border-navy-950/10 bg-white p-4 transition-luxury duration-200 hover:border-gold-500/40 hover:shadow-sm"
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                        done ? "bg-gold-500/20 text-gold-700" : "bg-gold-500/10 text-gold-700"
                      }`}
                    >
                      {done ? <Check size={18} /> : <Icon size={18} />}
                    </span>
                    <span className="flex-1">
                      <span className="flex items-center gap-2">
                        <span className="font-medium text-navy-950">{label}</span>
                        {badge ? (
                          <span className="rounded-full bg-gold-500 px-1.5 py-0.5 text-[10px] font-semibold text-navy-950">
                            {badge}
                          </span>
                        ) : done ? (
                          <span className="rounded-full bg-gold-500/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-gold-700">
                            Done
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-xs text-navy-700/60">{description}</span>
                    </span>
                    <ArrowRight
                      size={16}
                      className="mt-2 shrink-0 text-navy-950/20 transition-luxury duration-200 group-hover:translate-x-0.5 group-hover:text-gold-500"
                    />
                  </Link>
                  {secondaryLink ? (
                    <a
                      href={secondaryLink.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tap-target ml-1 flex w-fit items-center gap-1 text-xs text-navy-700/50 hover:text-gold-700"
                    >
                      {secondaryLink.label} <ExternalLink size={11} />
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <p className="text-center text-sm text-navy-700/50">
            Need something else — Templates, Check-In, Domain Search?{" "}
            <Link href="/admin" className="font-medium text-gold-700 underline underline-offset-4 hover:text-gold-800">
              Open the full dashboard
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
