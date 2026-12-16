import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/services/admin-auth";
import { getSocialConnection } from "@/services/social-connections";
import { resolveAdminEvent } from "@/lib/admin-event";
import { shouldRedirectOrganizerAway, shouldRedirectSessionOrganizerAway } from "@/lib/admin-roles";
import { linkedInOAuthConfigured } from "@/lib/linkedin-oauth";
import { instagramOAuthConfigured } from "@/lib/instagram-oauth";
import { tokenCryptoConfigured } from "@/lib/token-crypto";
import { SITE_URL } from "@/lib/constants";
import { LinkedInSharePanel } from "@/features/linkedin-share/linkedin-share-panel";

export const dynamic = "force-dynamic";

function connectError(label: string, code: string): string {
  const messages: Record<string, string> = {
    cancelled: `${label} connection was cancelled.`,
    expired: `That ${label} sign-in took too long. Please try again.`,
    signed_out: `You were signed out during the ${label} sign-in. Please sign in and try again.`,
    no_permission: `${label} didn't grant permission to post. Please try again and allow posting.`,
    save_failed: `Connected to ${label}, but saving the connection failed. Please try again.`,
    not_configured: `${label} sharing isn't set up on this site yet.`,
    no_account: "No Instagram account was shared. Connect again and tick your Instagram Business or Creator account when Meta asks which one to share.",
  };
  return messages[code] ?? `Couldn't connect to ${label}. Please try again.${label === "Instagram" ? " It needs an Instagram Business or Creator account." : ""}`;
}

/**
 * Share on LinkedIn & Instagram: every signed-in host connects their own
 * accounts once and posts EveryMoment pages (a screenshot of the page +
 * link + caption) to their own LinkedIn and/or Instagram. Open with ?url=<page> to start from a specific page
 * (see features/linkedin-share/share-on-linkedin-button.tsx).
 */
export default async function AdminLinkedInPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string; li_connected?: string; li_error?: string; ig_connected?: string; ig_error?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  if (shouldRedirectSessionOrganizerAway(admin.role)) redirect("/admin/my-sessions");
  if (shouldRedirectOrganizerAway(admin.role)) redirect("/admin/invitees");

  const params = await searchParams;
  const event = await resolveAdminEvent(admin);
  const [linkedin, instagram] = await Promise.all([getSocialConnection(admin.id, "linkedin"), getSocialConnection(admin.id, "instagram")]);
  const defaultUrl = params.url ?? (event ? `${SITE_URL}/events/${event.slug}` : SITE_URL);

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl text-navy-950">Share on LinkedIn &amp; Instagram</h1>
      <p className="mt-1 text-sm text-navy-700/60">
        Post any EveryMoment page to your own LinkedIn and Instagram, as a screenshot of the page with the link and your caption.
        You always see the post before it goes out.
      </p>

      {params.li_connected || params.ig_connected ? (
        <p className="mt-4 rounded-xl border border-emerald-600/20 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {params.ig_connected ? "Instagram" : "LinkedIn"} connected.
        </p>
      ) : null}
      {params.li_error ? (
        <p className="mt-4 rounded-xl border border-red-600/20 bg-red-50 px-4 py-3 text-sm text-red-800">{connectError("LinkedIn", params.li_error)}</p>
      ) : null}
      {params.ig_error ? (
        <p className="mt-4 rounded-xl border border-red-600/20 bg-red-50 px-4 py-3 text-sm text-red-800">{connectError("Instagram", params.ig_error)}</p>
      ) : null}

      <div className="mt-6">
        <LinkedInSharePanel
          available={{
            linkedin: linkedInOAuthConfigured() && tokenCryptoConfigured(),
            instagram: instagramOAuthConfigured() && tokenCryptoConfigured(),
          }}
          connections={{ linkedin, instagram }}
          defaultUrl={defaultUrl}
        />
      </div>
    </div>
  );
}
