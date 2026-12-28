import Link from "next/link";

import { Button } from "@/components/ui/button";
import { SiteShell } from "@/components/layout/site-shell";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { SITE_NAME } from "@/lib/constants";

export const metadata = { title: `Page not found | ${SITE_NAME}` };

export default function NotFound() {
  // The platform's own header (not the flagship event's honoree name, which is the Navbar's default).
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="flex min-h-[70vh] flex-col items-center justify-center bg-ivory-50 px-6 pt-24 text-center">
        <p className="font-display text-7xl leading-none text-gold-500 sm:text-8xl">404</p>
        <h1 className="mt-5 font-display text-3xl text-navy-950 sm:text-4xl">
          Page Not Found
        </h1>
        <p className="mt-4 max-w-sm text-sm text-navy-700/75">
          This page doesn&rsquo;t exist, or your invitation link may be
          incomplete. Please check the link and try again.
        </p>
        <div className="mt-8">
          <Button asChild>
            <Link href="/">Back to Home</Link>
          </Button>
        </div>
      </div>
    </SiteShell>
  );
}
