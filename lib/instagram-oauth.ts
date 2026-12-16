import "server-only";

import { deps } from "@/services/social-share";

/**
 * "Connect Instagram" for any signed-in user, via Meta's Instagram API with
 * Unified Login (the only Instagram setup Meta offers to new apps). The
 * person logs in with Instagram or Facebook, picks their business
 * portfolio and the Instagram account to share. Only Instagram
 * professional accounts (Business or Creator) can be posted to.
 *
 * Env:
 *   META_APP_ID, META_APP_SECRET   Meta app → App settings → Basic
 *   META_INSTAGRAM_CONFIG_ID       Use cases → Instagram API → API setup with
 *                                  Unified login → 1. Configure your app
 *   META_INSTAGRAM_REDIRECT_URI    optional; defaults to <site>/api/instagram/callback
 *   META_GRAPH_VERSION             optional; defaults to v26.0
 * Every callback URL used must be saved under "Redirect URL" on that same
 * Unified login page.
 */

export const IG_STATE_COOKIE = "em_ig_oauth";
export const graphBase = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION?.trim() || "v26.0"}`;

const env = (name: string) => process.env[name]?.trim() || "";

export function instagramOAuthConfigured(): boolean {
  return Boolean(env("META_APP_ID") && env("META_APP_SECRET") && env("META_INSTAGRAM_CONFIG_ID"));
}

export function instagramCallbackUrl(origin: string): string {
  return env("META_INSTAGRAM_REDIRECT_URI") || `${origin}/api/instagram/callback`;
}

export function instagramAuthorizeUrl(origin: string, state: string): string {
  const params = new URLSearchParams({
    client_id: env("META_APP_ID"),
    config_id: env("META_INSTAGRAM_CONFIG_ID"),
    redirect_uri: instagramCallbackUrl(origin),
    response_type: "code",
    state,
  });
  return `https://www.facebook.com/dialog/oauth?${params}`;
}

async function json(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

function metaError(body: Record<string, unknown>, fallback: string): string {
  const e = body.error as { message?: string } | string | undefined;
  return (typeof e === "string" ? e : e?.message) ?? fallback;
}

/**
 * Code → Business Integration System User access token. With the default
 * configuration this token never expires (Meta returns no expires_in), so
 * there's nothing to refresh.
 */
export async function exchangeInstagramCode(origin: string, code: string): Promise<{ accessToken: string; expiresIn: number | null }> {
  const params = new URLSearchParams({
    client_id: env("META_APP_ID"),
    client_secret: env("META_APP_SECRET"),
    redirect_uri: instagramCallbackUrl(origin),
    code,
  });
  const res = await deps.fetch(`${graphBase()}/oauth/access_token?${params}`, { signal: AbortSignal.timeout(15_000) });
  const body = await json(res);
  if (!res.ok || typeof body.access_token !== "string") throw new Error(metaError(body, `Instagram token exchange failed (HTTP ${res.status}).`));
  const expiresIn = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : null;
  return { accessToken: body.access_token, expiresIn };
}

/** The Instagram account the person shared during login (the first one, if they shared several). */
export async function fetchInstagramProfile(accessToken: string): Promise<{ igUserId: string; username: string | null } | null> {
  const res = await deps.fetch(
    `${graphBase()}/me/assigned_instagram_accounts?${new URLSearchParams({ fields: "id,username", access_token: accessToken })}`,
    { signal: AbortSignal.timeout(15_000) },
  );
  const body = await json(res);
  if (!res.ok) throw new Error(metaError(body, `Couldn't read your Instagram account (HTTP ${res.status}).`));
  const first = (Array.isArray(body.data) ? body.data[0] : undefined) as { id?: string | number; username?: string } | undefined;
  if (!first?.id) return null;
  return { igUserId: String(first.id), username: first.username ?? null };
}
