"use server";

import { redirect } from "next/navigation";

import { isTrustedRedirect, trustedClientConfig } from "@/features/chatgpt-app/config";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * Allow / Deny on the OAuth consent page (app/oauth/consent). Supabase Auth
 * owns the authorization request; these only answer it for the signed-in
 * user, re-checking on the server that the app asking is one EveryMoment
 * trusts (ChatGPT) — the page's own check is just for display.
 */

type Result = { success: false; error: string };

export async function answerConnectionAction(authorizationId: string, allow: boolean): Promise<Result> {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return { success: false, error: "You've been signed out — please sign in again." };

  const { data: details, error: detailsError } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (detailsError || !details) return { success: false, error: "This connection request has expired. Go back to ChatGPT and connect again." };
  if ("redirect_url" in details) redirect(details.redirect_url);

  const trusted = trustedClientConfig();
  if (allow && !trusted.clientIds.includes(details.client.id) && !isTrustedRedirect(details.redirect_uri, trusted.redirectOrigins)) {
    return { success: false, error: "EveryMoment only connects to ChatGPT. This request came from another app." };
  }

  const { data, error } = allow
    ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (error || !data) return { success: false, error: "That didn't go through. Go back to ChatGPT and connect again." };
  redirect(data.redirect_url);
}
