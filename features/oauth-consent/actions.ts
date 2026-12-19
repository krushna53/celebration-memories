"use server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { getSocialConnection } from "@/services/social-connections";
import { createAuthCode, getClient, redirectMatches } from "@/services/oauth-server";
import { parseAuthorizeRequest, redirectWith } from "@/services/oauth-authorize";

type Result = { success: true; redirectTo: string } | { success: false; error: string };

/**
 * "Allow" on /oauth/authorize. If neither LinkedIn nor Instagram is
 * connected yet, first sends them to LinkedIn and back here (?approve=1
 * finishes automatically), so EveryMoment login + LinkedIn happen in one
 * visit. Instagram can be connected from the same page (optional).
 * Then hands Claude a one-time code.
 */
export async function approveAuthorizationAction(query: string): Promise<Result> {
  const req = parseAuthorizeRequest(new URLSearchParams(String(query ?? "")));
  if ("error" in req) return { success: false, error: req.error };
  const client = await getClient(req.clientId);
  if (!client || !redirectMatches(client, req.redirectUri)) return { success: false, error: "This login link isn't valid. Start again from Claude." };

  const admin = await getCurrentAdmin();
  if (!admin || (admin.role !== "owner" && admin.role !== "client")) return { success: false, error: "Please sign in with your EveryMoment account first." };

  const [linkedIn, instagram] = await Promise.all([getSocialConnection(admin.id, "linkedin"), getSocialConnection(admin.id, "instagram")]);
  const live = (c: typeof linkedIn) => Boolean(c && !c.expired);
  if (!live(linkedIn) && !live(instagram)) {
    const back = `/oauth/authorize?${req.query}&approve=1`;
    return { success: true, redirectTo: `/api/linkedin/connect?returnTo=${encodeURIComponent(back)}` };
  }

  const code = await createAuthCode({
    clientId: req.clientId,
    userId: admin.id,
    displayName: admin.name ?? admin.email,
    redirectUri: req.redirectUri,
    codeChallenge: req.codeChallenge,
    scope: req.scope,
    resource: req.resource,
  });
  return { success: true, redirectTo: redirectWith(req.redirectUri, { code, state: req.state }) };
}

/** "Cancel": tell Claude the person said no. */
export async function denyAuthorizationAction(query: string): Promise<Result> {
  const req = parseAuthorizeRequest(new URLSearchParams(String(query ?? "")));
  if ("error" in req) return { success: false, error: req.error };
  const client = await getClient(req.clientId);
  if (!client || !redirectMatches(client, req.redirectUri)) return { success: false, error: "This login link isn't valid." };
  return { success: true, redirectTo: redirectWith(req.redirectUri, { error: "access_denied", state: req.state }) };
}
