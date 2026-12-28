import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SiteShell } from "@/components/layout/site-shell";
import { AccountSignIn } from "@/features/account/account-sign-in";
import { ConsentButtons } from "@/features/chatgpt-app/consent-buttons";
import { consentAppFor, type ConsentApp } from "@/features/mailer/mcp-oauth";
import { AcceptTerms } from "@/features/legal/accept-terms";
import { mailerAdmin } from "@/services/mailer/mcp-consent";
import { mustAgreeFirst } from "@/services/mailer/terms-gate";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connect your account | EveryMoment", robots: { index: false, follow: false } };

const ACCESS: Record<ConsentApp, { can: string[]; cannot: string[] }> = {
  chatgpt: {
    can: ["See your account email and which wedding pages you manage", "Later: create and edit wedding page drafts, and publish them when you confirm"],
    cannot: ["See your guest list, RSVP answers, photos or videos", "Make payments or change your plan"],
  },
  mailer: {
    can: [
      "See your Event Mailer's upcoming birthdays and work anniversaries (names and dates)",
      "Prepare birthday / anniversary posts and edit their captions",
      "Send the day's birthday and anniversary emails, and post to your connected LinkedIn and Instagram, each time you confirm in Claude",
    ],
    cannot: ["See your contacts' email addresses or phone numbers", "Change your contacts, settings, connected accounts or plan"],
  },
};
const APP_NAME: Record<ConsentApp, string> = { chatgpt: "ChatGPT", mailer: "Claude" };

/**
 * OAuth consent screen for Supabase Auth's OAuth 2.1 server (Authentication →
 * OAuth Server → Authorization Path = /oauth/consent). Supabase sends the
 * user here with ?authorization_id=…; they sign in if needed, then Allow or
 * Deny (features/chatgpt-app/consent-actions.ts). Serves both the ChatGPT
 * wedding app and the Event Mailer's Claude connector (features/mailer/mcp-oauth.ts).
 * Disconnect is at /account/connected-apps.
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
    body = <Notice title="Link not valid" text="Go back to ChatGPT or Claude and connect EveryMoment again." />;
  } else if (!signedIn) {
    body = (
      <AccountSignIn
        next={`/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`}
        intro="Sign in to the EveryMoment account you want to connect (for the Event Mailer: your Mailer admin account)."
        sentMessage="Check your email for a sign-in link. It brings you back here to finish connecting."
      />
    );
  } else {
    const { data: details, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error || !details) {
      body = <Notice title="This request has expired" text="Go back to ChatGPT or Claude and connect EveryMoment again." />;
    } else if ("redirect_url" in details) {
      redirect(details.redirect_url);
    } else {
      const app = consentAppFor(details.client.id, details.redirect_uri);
      const admin = app === "mailer" ? await mailerAdmin(details.user.id) : null;
      const notAdmin = app === "mailer" && !admin;
      const canAllow = Boolean(app) && !notAdmin;
      const access = app ? ACCESS[app] : null;
      // Agreeing refreshes this page, which then asks about the connection.
      const askTerms = admin !== null && (await mustAgreeFirst(admin.role));
      body = askTerms ? (
        <AcceptTerms />
      ) : (
        <div className="rounded-2xl border border-navy-950/10 bg-white p-8">
          <h1 className="font-display text-2xl text-navy-950">
            Connect {details.client.name || (app ? APP_NAME[app] : "this app")} to {app === "mailer" ? "your Event Mailer" : "EveryMoment"}
          </h1>
          <p className="mt-2 text-sm text-navy-700/70">
            Signed in as <strong className="text-navy-950">{details.user.email}</strong>
          </p>
          {canAllow && access ? (
            <>
              <h2 className="mt-6 text-sm font-semibold text-navy-950">It will be able to</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-navy-700/80">
                {access.can.map((line) => (
                  <li key={line}>{line}</li>
                ))}
                {admin?.role === "owner" && <li>As the platform owner: read EveryMoment&rsquo;s own marketing plan and draft posts. Only you can approve them, in the admin</li>}
              </ul>
              <h2 className="mt-4 text-sm font-semibold text-navy-950">It won&rsquo;t be able to</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-navy-700/80">
                {access.cannot.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : notAdmin ? (
            <p className="mt-6 text-sm font-medium text-red-600" role="alert">
              This account isn&rsquo;t an Event Mailer admin. Sign out and sign in with your company&rsquo;s Mailer account, then connect from Claude again.
            </p>
          ) : (
            <p className="mt-6 text-sm font-medium text-red-600" role="alert">
              EveryMoment only connects to ChatGPT and Claude, and this request came from another app. Don&rsquo;t continue unless you started it yourself.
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
