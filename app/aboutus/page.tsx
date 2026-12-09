import type { Metadata } from "next";

import { SiteShell } from "@/components/layout/site-shell";
import { AboutPageContent } from "@/features/about/about-page-content";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { SITE_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: "About Us | EveryMoment",
  description:
    "Why we built EveryMoment: one link for your event's invitation, RSVPs, schedule and every photo your guests take, for birthdays, weddings, reunions and more.",
};

export default function AboutUsPage() {
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin transparentUntilScroll>
      <AboutPageContent />
    </SiteShell>
  );
}
