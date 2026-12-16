import type { Metadata } from "next";

import { SiteShell } from "@/components/layout/site-shell";
import { AboutPageContent } from "@/features/about/about-page-content";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { SITE_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: `About us | ${SITE_NAME}`,
  description:
    "EveryMoment puts the invitation, RSVP, schedule and every guest's photos for an event on one link. Here's what we believe and how it works.",
};

export default function AboutUsPage() {
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin transparentUntilScroll>
      <AboutPageContent />
    </SiteShell>
  );
}
