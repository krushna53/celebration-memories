import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SiteShell } from "@/components/layout/site-shell";
import { AcceptTerms } from "@/features/legal/accept-terms";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { safeAuthNext } from "@/lib/auth-redirect";
import { hasAcceptedLatest } from "@/lib/legal";
import { currentLegalUser } from "@/services/legal-acceptance";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Our terms | EveryMoment", robots: { index: false, follow: false } };

/** Asked once after "Sign in with Google" on the login page (app/auth/callback), which has no terms box of its own. */
export default async function AcceptTermsPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next: raw } = await searchParams;
  const next = safeAuthNext(typeof raw === "string" ? raw : null, "/login");
  const user = await currentLegalUser();
  if (!user) redirect("/login");
  if (hasAcceptedLatest(user)) redirect(next);

  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="px-4 py-16">
        <AcceptTerms via="google-signin" />
      </div>
    </SiteShell>
  );
}
