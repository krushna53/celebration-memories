import type { Metadata } from "next";

import { getCurrentAdmin } from "@/services/admin-auth";
import { getSocialConnection } from "@/services/social-connections";
import { getClient, redirectMatches } from "@/services/oauth-server";
import { parseAuthorizeRequest } from "@/services/oauth-authorize";
import { instagramOAuthConfigured } from "@/lib/instagram-oauth";
import { ConsentPanel, SignInPanel } from "@/features/oauth-consent/panels";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connect Claude | EveryMoment", robots: { index: false, follow: false } };

const LI_ERRORS: Record<string, string> = {
  cancelled: "LinkedIn connection was cancelled. Click Allow to try again.",
  no_permission: "LinkedIn didn't grant permission to post. Click Allow and approve posting.",
};

/**
 * Where Claude sends people to log in, once: EveryMoment sign-in (the
 * password is only ever typed here), then Allow, which also connects
 * LinkedIn if needed. See services/oauth-server.ts.
 */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const req = parseAuthorizeRequest(raw);
  const client = "error" in req ? null : await getClient(req.clientId);
  const admin = await getCurrentAdmin();

  let body: React.ReactNode;
  if ("error" in req) {
    body = <p className="text-center text-sm text-brand-ink/70">{req.error}</p>;
  } else if (!client || !redirectMatches(client, req.redirectUri)) {
    body = <p className="text-center text-sm text-brand-ink/70">This login link isn&apos;t valid any more. Start again from Claude.</p>;
  } else if (!admin) {
    body = <SignInPanel returnPath={`/oauth/authorize?${req.query}`} />;
  } else if (admin.role !== "owner" && admin.role !== "client") {
    body = <p className="text-center text-sm text-brand-ink/70">This account can&apos;t be used with Claude. Sign in with an event host account.</p>;
  } else {
    const [linkedIn, instagram] = await Promise.all([getSocialConnection(admin.id, "linkedin"), getSocialConnection(admin.id, "instagram")]);
    const connected = linkedIn && !linkedIn.expired ? (linkedIn.displayName ?? "your profile") : null;
    const igConnected = instagram && !instagram.expired ? (instagram.displayName ?? "your account") : null;
    const igError = raw.ig_error === "no_account" ? "No Instagram account was shared. Connect again and tick your Instagram account when Meta asks." : typeof raw.ig_error === "string" ? "Couldn't connect Instagram. It needs an Instagram Business or Creator account; try again." : null;
    const liError = typeof raw.li_error === "string" ? LI_ERRORS[raw.li_error] ?? "Couldn't connect LinkedIn. Click Allow to try again." : null;
    body = (
      <>
        {liError ? <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{liError}</p> : null}
        {igError ? <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{igError}</p> : null}
        <ConsentPanel
          query={req.query}
          clientName={client.clientName}
          account={admin.name ?? admin.email}
          linkedInName={connected}
          instagramName={igConnected}
          instagramAvailable={instagramOAuthConfigured()}
          autoApprove={raw.approve === "1" && Boolean(connected || igConnected) && !liError}
        />
      </>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-navy px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl">
        <div className="mb-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/everymoment-logo-icon.svg" alt="" aria-hidden="true" className="mx-auto h-10 w-10" />
          <h1 className="mt-3 font-display text-2xl text-brand-ink">Connect Claude</h1>
          <p className="mt-1 text-sm text-brand-ink/60">to your EveryMoment account</p>
        </div>
        {body}
      </div>
    </div>
  );
}
