import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/services/admin-auth";
import { getSocialConnection } from "@/services/social-connections";
import { resolveAdminEvent } from "@/lib/admin-event";
import { shouldRedirectOrganizerAway, shouldRedirectSessionOrganizerAway } from "@/lib/admin-roles";
import { linkedInOAuthConfigured } from "@/lib/linkedin-oauth";
import { tokenCryptoConfigured } from "@/lib/token-crypto";
import { SITE_URL } from "@/lib/constants";
import { LinkedInSharePanel } from "@/features/linkedin-share/linkedin-share-panel";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  cancelled: "LinkedIn connection was cancelled.",
  expired: "That LinkedIn sign-in took too long. Please try again.",
  signed_out: "You were signed out during the LinkedIn sign-in. Please sign in and try again.",
  no_permission: "LinkedIn didn't grant permission to post. Please try again and allow posting.",
  save_failed: "Connected to LinkedIn, but saving the connection failed. Please try again.",
  failed: "Couldn't connect to LinkedIn. Please try again.",
  not_configured: "LinkedIn sharing isn't set up on this site yet.",
};

/**
 * Share on LinkedIn: every signed-in host connects their own LinkedIn once
 * and posts EveryMoment pages (a full-page screenshot + link + caption) to
 * their own profile. Open with ?url=<page> to start from a specific page
 * (see features/linkedin-share/share-on-linkedin-button.tsx).
 */
export default async function AdminLinkedInPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string; li_connected?: string; li_error?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  if (shouldRedirectSessionOrganizerAway(admin.role)) redirect("/admin/my-sessions");
  if (shouldRedirectOrganizerAway(admin.role)) redirect("/admin/invitees");

  const params = await searchParams;
  const event = await resolveAdminEvent(admin);
  const connection = await getSocialConnection(admin.id, "linkedin");
  const defaultUrl = params.url ?? (event ? `${SITE_URL}/events/${event.slug}` : SITE_URL);

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl text-navy-950">Share on LinkedIn</h1>
      <p className="mt-1 text-sm text-navy-700/60">
        Post any EveryMoment page to your own LinkedIn profile, as a full-page screenshot with the link and your caption.
        You always see the post before it goes out.
      </p>

      {params.li_connected ? (
        <p className="mt-4 rounded-xl border border-emerald-600/20 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">LinkedIn connected.</p>
      ) : null}
      {params.li_error ? (
        <p className="mt-4 rounded-xl border border-red-600/20 bg-red-50 px-4 py-3 text-sm text-red-800">
          {ERRORS[params.li_error] ?? ERRORS.failed}
        </p>
      ) : null}

      <div className="mt-6">
        <LinkedInSharePanel
          available={linkedInOAuthConfigured() && tokenCryptoConfigured()}
          connection={connection}
          defaultUrl={defaultUrl}
        />
      </div>
    </div>
  );
}
