"use server";

import { redirect } from "next/navigation";

import { consentAppFor } from "@/features/mailer/mcp-oauth";
import { mailerAdmin } from "@/services/mailer/mcp-consent";
import { mailerTermsProblem } from "@/services/mailer/terms-gate";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * Allow / Deny on the OAuth consent page (app/oauth/consent). Supabase Auth
 * owns the authorization request; these only answer it for the signed-in
 * user, re-checking on the server that the app asking is one EveryMoment
 * trusts (ChatGPT, or Claude for the Event Mailer — and then only for a
 * Mailer admin) — the page's own check is just for display.
 */

type Result = { success: false; error: string };

export async function answerConnectionAction(authorizationId: string, allow: boolean): Promise<Result> {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return { success: false, error: "You've been signed out — please sign in again." };

  const { data: details, error: detailsError } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (detailsError || !details) return { success: false, error: "This connection request has expired. Go back to the app and connect again." };
  if ("redirect_url" in details) redirect(details.redirect_url);

  if (allow) {
    const app = consentAppFor(details.client.id, details.redirect_uri);
    if (!app) return { success: false, error: "EveryMoment only connects to ChatGPT and Claude. This request came from another app." };
    if (app === "mailer") {
      const admin = await mailerAdmin(user.id);
      if (!admin) return { success: false, error: "This account isn't an Event Mailer admin. Sign in with your company's Mailer account." };
      const terms = await mailerTermsProblem(admin);
      if (terms) return { success: false, error: terms };
    }
  }

  const { data, error } = allow
    ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (error || !data) return { success: false, error: "That didn't go through. Go back to the app and connect again." };
  redirect(data.redirect_url);
}
