import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SiteShell } from "@/components/layout/site-shell";
import { AccountSignIn } from "@/features/account/account-sign-in";
import { isTrustedRedirect, trustedClientConfig } from "@/features/chatgpt-app/config";
import { ConsentButtons } from "@/features/chatgpt-app/consent-buttons";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connect your account | EveryMoment", robots: { index: false, follow: false } };

const WHAT_IT_CAN_DO = [
  "See your account email and which wedding pages you manage",
  "Later: create and edit wedding page drafts, and publish them when you confirm",
];
const WHAT_IT_CANNOT_DO = ["See your guest list, RSVP answers, photos or videos", "Make payments or change your plan"];

/**
 * OAuth consent screen for Supabase Auth's OAuth 2.1 server (Authentication →
 * OAuth Server → Authorization Path = /oauth/consent). Supabase sends the
 * user here with ?authorization_id=…; they sign in if needed, then Allow or
 * Deny (features/chatgpt-app/consent-actions.ts). Disconnect is at
 * /account/connected-apps.
 */
export default async function OAuthConsentPage({ searchParams }: { searchParams: Promise<{ authorization_id?: string }> }) {
  const { authorization_id: authorizationId = "" } = await searchParams;
  const valid = /^[A-Za-z0-9._~-]{1,200}$/.test(authorizationId);

  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const signedIn = Boolean(user && !user.is_anonymous);

  let body: React.ReactNode;
  if (!valid) {
    body = <Notice title="Link not valid" text="Go back to ChatGPT and connect EveryMoment again." />;
  } else if (!signedIn) {
    body = (
      <AccountSignIn
        next={`/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`}
        intro="Sign in to the EveryMoment account you want ChatGPT to use."
        sentMessage="Check your email for a sign-in link. It brings you back here to finish connecting."
      />
    );
  } else {
    const { data: details, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error || !details) {
      body = <Notice title="This request has expired" text="Go back to ChatGPT and connect EveryMoment again." />;
    } else if ("redirect_url" in details) {
      redirect(details.redirect_url);
    } else {
      const trusted = trustedClientConfig();
      const canAllow = trusted.clientIds.includes(details.client.id) || isTrustedRedirect(details.redirect_uri, trusted.redirectOrigins);
      body = (
        <div className="rounded-2xl border border-navy-950/10 bg-white p-8">
          <h1 className="font-display text-2xl text-navy-950">Connect {details.client.name || "this app"} to EveryMoment</h1>
          <p className="mt-2 text-sm text-navy-700/70">
            Signed in as <strong className="text-navy-950">{details.user.email}</strong>
          </p>
          {canAllow ? (
            <>
              <h2 className="mt-6 text-sm font-semibold text-navy-950">It will be able to</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-navy-700/80">
                {WHAT_IT_CAN_DO.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <h2 className="mt-4 text-sm font-semibold text-navy-950">It won&rsquo;t be able to</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-navy-700/80">
                {WHAT_IT_CANNOT_DO.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-6 text-sm font-medium text-red-600" role="alert">
              EveryMoment only connects to ChatGPT, and this request came from another app. Don&rsquo;t continue unless you started it yourself.
            </p>
          )}
          <ConsentButtons authorizationId={authorizationId} canAllow={canAllow} />
          <p className="mt-6 text-xs text-navy-700/60">
            You can disconnect at any time from{" "}
            <Link href="/account/connected-apps" className="underline underline-offset-4">
              Connected apps
            </Link>
            .
          </p>
        </div>
      );
    }
  }

  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="mx-auto max-w-md px-4 py-16">{body}</div>
    </SiteShell>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-navy-950/10 bg-white p-8 text-center">
      <h1 className="font-display text-2xl text-navy-950">{title}</h1>
      <p className="mt-2 text-sm text-navy-700/70">{text}</p>
    </div>
  );
}
