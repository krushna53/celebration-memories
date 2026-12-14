import type { Metadata } from "next";

import { SiteShell } from "@/components/layout/site-shell";
import { AccountSignIn } from "@/features/account/account-sign-in";
import { DisconnectButton } from "@/features/chatgpt-app/disconnect-button";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connected apps | EveryMoment", robots: { index: false, follow: false } };

/** Apps (such as ChatGPT) the signed-in user has allowed into their account, with Disconnect. */
export default async function ConnectedAppsPage() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const signedIn = Boolean(user && !user.is_anonymous);
  const { data: grants, error } = signedIn ? await supabase.auth.oauth.listGrants() : { data: null, error: null };

  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="mx-auto max-w-xl px-4 py-16">
        <h1 className="font-display text-3xl text-navy-950">Connected apps</h1>
        <p className="mt-2 text-sm text-navy-700/70">Apps you&rsquo;ve allowed to use your EveryMoment account. Disconnecting one signs it out straight away.</p>
        <div className="mt-8">
          {!signedIn ? (
            <AccountSignIn
              next="/account/connected-apps"
              intro="Sign in to see the apps connected to your account."
              sentMessage="Check your email for a sign-in link. It brings you back here."
            />
          ) : error ? (
            <p className="text-sm text-red-600" role="alert">
              Your connected apps couldn&rsquo;t be loaded. Please try again.
            </p>
          ) : !grants?.length ? (
            <p className="rounded-2xl border border-navy-950/10 bg-white p-6 text-sm text-navy-700/70">No apps are connected to {user?.email}.</p>
          ) : (
            <ul className="divide-y divide-navy-950/10 rounded-2xl border border-navy-950/10 bg-white">
              {grants.map((grant) => (
                <li key={grant.client.id} className="flex items-center justify-between gap-4 p-5">
                  <div>
                    <p className="font-medium text-navy-950">{grant.client.name || "Unnamed app"}</p>
                    <p className="text-xs text-navy-700/60">Connected {new Date(grant.granted_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</p>
                  </div>
                  <DisconnectButton clientId={grant.client.id} name={grant.client.name || "this app"} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </SiteShell>
  );
}
