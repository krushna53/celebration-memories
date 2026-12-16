import "server-only";

import { deps } from "@/services/social-share";

/**
 * "Connect LinkedIn" for any signed-in user (Sign In with LinkedIn using
 * OpenID Connect + Share on LinkedIn, both self-serve LinkedIn products).
 * Env: LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET. Every redirect URL used
 * (http://localhost:3000/api/linkedin/callback, https://everymoment.in/…)
 * must be listed under the LinkedIn app's Auth → Authorized redirect URLs.
 */

export const LINKEDIN_SCOPES = "openid profile w_member_social";
export const STATE_COOKIE = "em_li_oauth";

export function linkedInOAuthConfigured(): boolean {
  return Boolean(process.env.LINKEDIN_CLIENT_ID?.trim() && process.env.LINKEDIN_CLIENT_SECRET?.trim());
}

export function callbackUrl(origin: string): string {
  return process.env.LINKEDIN_REDIRECT_URI?.trim() || `${origin}/api/linkedin/callback`;
}

export function authorizeUrl(origin: string, state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.LINKEDIN_CLIENT_ID!.trim(),
    redirect_uri: callbackUrl(origin),
    state,
    scope: LINKEDIN_SCOPES,
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params}`;
}

/** Only same-site dashboard paths (or the Claude sign-in page) may be returned to after connecting. */
export function safeReturnTo(raw: string | null | undefined): string {
  if (!raw || raw.startsWith("//") || raw.includes("\\") || /[\u0000-\u001f]/.test(raw)) return "/admin/linkedin";
  // The dashboard, or the Claude sign-in page (app/oauth/authorize), which connects LinkedIn on the way.
  if (!raw.startsWith("/admin") && !raw.startsWith("/oauth/authorize?")) return "/admin/linkedin";
  return raw;
}

export async function exchangeCode(origin: string, code: string): Promise<{ accessToken: string; expiresIn: number | null; scope: string | null }> {
  const res = await deps.fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl(origin),
      client_id: process.env.LINKEDIN_CLIENT_ID!.trim(),
      client_secret: process.env.LINKEDIN_CLIENT_SECRET!.trim(),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; scope?: string; error_description?: string };
  if (!res.ok || !body.access_token) throw new Error(body.error_description ?? `LinkedIn token exchange failed (HTTP ${res.status}).`);
  return { accessToken: body.access_token, expiresIn: body.expires_in ?? null, scope: body.scope ?? null };
}

export async function fetchMember(accessToken: string): Promise<{ memberId: string; name: string | null }> {
  const res = await deps.fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { sub?: string; name?: string };
  if (!res.ok || !body.sub) throw new Error(`Couldn't read your LinkedIn profile (HTTP ${res.status}).`);
  return { memberId: body.sub, name: body.name ?? null };
}
