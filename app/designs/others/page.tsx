import type { Metadata } from "next";
import { Play } from "lucide-react";

import { SiteShell } from "@/components/layout/site-shell";
import { StartBuildingButton } from "@/features/start/start-building-button";
import { SampleEventsGrid } from "@/features/platform/sample-events-grid";
import { DesignTabs } from "@/features/platform/design-tabs";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { WalkthroughVideo } from "@/features/platform/walkthrough-video";
import { SITE_URL } from "@/lib/constants";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Sample Events — See What You Can Build | EveryMoment",
  description:
    "Explore live sample event pages — a birthday, a college reunion and a workshop — with invites, RSVP, schedules and photo sharing. Then create your own, free.",
  alternates: { canonical: `${SITE_URL}/designs/others` },
};

/** Public showcase of the sample events (events.is_demo) — the link to share for people to try EveryMoment. */
export default function SamplesPage() {
  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} showLogin>
      {/* same frame as the Wedding tab (app/designs/wedding) so switching tabs keeps everything in place */}
      <div className="bg-ivory-50 px-4 pb-24 pt-24 sm:px-8 sm:pt-28">
        <div className="mx-auto max-w-6xl">
          <div>
            <DesignTabs active="others" />
            <p className="mt-5 text-xs uppercase tracking-[0.3em] text-gold-600">See it live</p>
            <h1 className="mt-2 font-display text-4xl leading-tight text-navy-950 sm:text-6xl">Sample event pages</h1>
            <p className="mt-3 max-w-xl text-navy-700">
              These are real, working pages — open one on your phone, RSVP, look at the schedule and the photo wall. Then
              build your own in a few minutes.
            </p>
            <a
              href="#how-it-works"
              className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-navy-950 underline underline-offset-4"
            >
              <Play size={15} aria-hidden="true" />
              Watch how to make one (1 min)
            </a>
          </div>
          <div className="mt-10">
            <SampleEventsGrid />
          </div>
          <section
            id="how-it-works"
            aria-labelledby="how-it-works-heading"
            className="mt-14 grid scroll-mt-24 items-center gap-8 rounded-3xl border border-navy-950/10 bg-white p-6 sm:p-10 md:grid-cols-[1fr_300px]"
          >
            <div>
              <h2 id="how-it-works-heading" className="font-display text-2xl text-navy-950 sm:text-3xl">
                How to make your event page
              </h2>
              <ol className="mt-5 grid list-decimal gap-3 pl-5 text-navy-700 marker:font-semibold marker:text-navy-950">
                <li>Choose the occasion and what you&rsquo;d like to make.</li>
                <li>Add the names, date and venue.</li>
                <li>Add RSVP questions and photos, or skip them for now.</li>
                <li>Pick a design and see your finished page.</li>
                <li>Create an account, choose a plan and share the link.</li>
              </ol>
              <p className="mt-5 text-sm text-navy-700">The video uses made-up names and has no sound.</p>
            </div>
            <WalkthroughVideo
              name="event-page"
              label="One-minute silent video: making a birthday page, from choosing the occasion to previewing the finished page"
              width={720}
              height={1280}
              className="mx-auto max-w-[300px]"
            />
          </section>
          <div className="mt-14 rounded-3xl bg-navy-950 px-6 py-10 text-center text-ivory-50 sm:px-10">
            <h2 className="font-display text-2xl sm:text-3xl">Ready to create yours?</h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-ivory-100/75">
              Free to try. No account needed until you&rsquo;re happy with how it looks.
            </p>
            <div className="mt-6 flex justify-center">
              <StartBuildingButton size="lg">Create your event — free</StartBuildingButton>
            </div>
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
