import { SITE_URL } from "@/lib/constants";

/**
 * URLs and trust settings for the ChatGPT app's OAuth setup. EveryMoment's
 * Supabase Auth project is the authorization server (its OAuth 2.1 server
 * feature); /mcp is the protected resource. See docs/chatgpt-app/README.md.
 */

/** The MCP endpoint — the OAuth "resource" ChatGPT asks tokens for. */
export const MCP_URL = `${SITE_URL}/mcp`;

/** RFC 9728 metadata for /mcp, at the path-suffixed well-known URL. */
export const RESOURCE_METADATA_URL = `${SITE_URL}/.well-known/oauth-protected-resource/mcp`;

/** Scopes requested from Supabase Auth. It has no custom scopes; `email` is its default. */
export const OAUTH_SCOPES = ["email"];

/** Supabase Auth's issuer (`iss` in its tokens), e.g. https://<ref>.supabase.co/auth/v1. */
export function oauthIssuer(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set.");
  return `${url.replace(/\/+$/, "")}/auth/v1`;
}

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

/**
 * Which OAuth clients' tokens /mcp accepts: a client listed in
 * MCP_OAUTH_CLIENT_IDS, or one whose every registered redirect URI is on an
 * origin in MCP_OAUTH_REDIRECT_ORIGINS (default ChatGPT's). The second rule
 * covers clients ChatGPT registers itself; a token for any other app the
 * user may have connected to their account is refused here.
 */
export function trustedClientConfig() {
  return {
    clientIds: list(process.env.MCP_OAUTH_CLIENT_IDS),
    redirectOrigins: list(process.env.MCP_OAUTH_REDIRECT_ORIGINS ?? "https://chatgpt.com"),
  };
}

/** True when `uri` is an https URL on one of `origins`. */
export function isTrustedRedirect(uri: string, origins: string[]): boolean {
  try {
    const url = new URL(uri);
    return url.protocol === "https:" && origins.includes(url.origin);
  } catch {
    return false;
  }
}
