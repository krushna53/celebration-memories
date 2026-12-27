import type { Metadata } from "next";
import { Bot, Camera, CalendarClock, Gamepad2, Heart, Images, Mic, Share2, Video } from "lucide-react";

import { SiteShell } from "@/components/layout/site-shell";
import { SectionHeading } from "@/components/ui/section-heading";
import { Reveal } from "@/components/motion/reveal";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { SITE_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: `Guest Guide — How to RSVP & Share Memories | ${SITE_NAME}`,
  description: "New to an EveryMoment invitation? Here's how to RSVP, check the schedule, and share your photos, videos, and messages.",
};

const STEPS = [
  {
    icon: Heart,
    title: "RSVP",
    body: "Let the host know if you're coming, maybe, or can't make it — with how many adults and children, and your meal preference. You can update your response any time by opening the same link again.",
  },
  {
    icon: CalendarClock,
    title: "Check the day's schedule & menu",
    body: "If your host has set one up, see the run of show for the day (like when cake-cutting or games happen) and what's on the menu, with dietary tags — right from your phone.",
  },
  {
    icon: Bot,
    title: "Chat with the AI host",
    body: "Some events have a friendly chat assistant on the homepage — ask it questions, and it can point you toward RSVPing, sharing a memory, or a game to play. It can speak its replies aloud, and you can talk back instead of typing.",
  },
  {
    icon: Gamepad2,
    title: "Play a game",
    body: "If your host has set one up, join a Word Search or Housie (Tambola) game from your own phone and see the fun live with other guests.",
  },
  {
    icon: Camera,
    title: "Share photos",
    body: "Upload multiple photos at once, with an optional caption on each.",
  },
  {
    icon: Video,
    title: "Share a video",
    body: "Upload an existing video, or record one right in your browser — no separate app needed.",
  },
  {
    icon: Mic,
    title: "Share a voice message",
    body: "Upload an audio file, or record a short message directly from your phone or computer's microphone.",
  },
  {
    icon: Images,
    title: "Sign the guest book",
    body: "Leave a message (and optionally your country and a photo) for the host to treasure.",
  },
  {
    icon: Share2,
    title: "Everything you and other guests share",
    body: "Once approved by the host, photos, videos, voice messages, and guest book notes appear together on the public Memory Wall for everyone to enjoy.",
  },
];

/**
 * Public-facing guide explaining what a visitor/guest can do on the
 * site — separate from the admin walkthrough at /admin/help.
 */
export default function VisitorGuidePage() {
  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <SectionHeading as="h1"
            eyebrow="For Guests"
            title="What You Can Do Here"
            description="A quick walkthrough of everything available from your invitation link."
          />

          <div className="mt-14 grid gap-5">
            {STEPS.map((step, i) => (
              <Reveal key={step.title} delay={i * 0.04}>
                <div className="flex items-start gap-4 rounded-2xl border border-navy-950/10 bg-white p-5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-500/10 text-gold-600">
                    <step.icon size={20} />
                  </span>
                  <div>
                    <h3 className="font-display text-base text-navy-950">{step.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-navy-700/75">
                      {step.body}
                    </p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>

          <p className="mt-12 text-center text-sm text-navy-700/60">
            Didn&rsquo;t receive a personal invitation link? Reach out to your host
            directly — they can send you one.
          </p>
        </div>
      </div>
    </SiteShell>
  );
}
