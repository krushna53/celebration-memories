import type { Metadata } from "next";

import { SiteShell } from "@/components/layout/site-shell";
import { AboutPageContent, content } from "@/features/about/about-page-content";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { SITE_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: content.meta.title,
  description: content.meta.description,
};

export default function AboutUsPage() {
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin transparentUntilScroll>
      <AboutPageContent />
    </SiteShell>
  );
}
