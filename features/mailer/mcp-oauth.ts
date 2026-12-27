import { isTrustedRedirect, trustedClientConfig } from "@/features/chatgpt-app/config";
import { SITE_URL } from "@/lib/constants";

/**
 * OAuth settings for the Event Mailer's Claude connector (app/api/mcp).
 * It shares EveryMoment's Supabase Auth OAuth 2.1 server and consent page
 * (/oauth/consent) with the ChatGPT app, but trusts a different set of
 * clients: only Claude's, so a token issued to ChatGPT can't reach the
 * Mailer and a token issued to Claude can't reach the ChatGPT app.
 */

/** The Mailer's MCP endpoint — the OAuth "resource" Claude asks tokens for. */
export const MAILER_MCP_URL = `${SITE_URL}/api/mcp`;

/** RFC 9728 metadata for /api/mcp, at the path-suffixed well-known URL. */
export const MAILER_RESOURCE_METADATA_URL = `${SITE_URL}/.well-known/oauth-protected-resource/api/mcp`;

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

/**
 * Which OAuth clients' tokens /api/mcp accepts: one listed in
 * MAILER_MCP_OAUTH_CLIENT_IDS, or one whose every registered redirect URI is
 * on an origin in MAILER_MCP_OAUTH_REDIRECT_ORIGINS (default Claude's web
 * apps, whose callback is https://claude.ai/api/mcp/auth_callback).
 */
export function mailerTrustedClientConfig() {
  return {
    clientIds: list(process.env.MAILER_MCP_OAUTH_CLIENT_IDS),
    redirectOrigins: list(process.env.MAILER_MCP_OAUTH_REDIRECT_ORIGINS ?? "https://claude.ai,https://claude.com"),
  };
}

export type ConsentApp = "chatgpt" | "mailer";

/**
 * Which EveryMoment app an authorization request is for, from the client
 * asking (its id or the redirect URI it gave), or null when it is neither —
 * such a request must not be allowed.
 */
export function consentAppFor(clientId: string, redirectUri: string): ConsentApp | null {
  const mailer = mailerTrustedClientConfig();
  if (mailer.clientIds.includes(clientId) || isTrustedRedirect(redirectUri, mailer.redirectOrigins)) return "mailer";
  const chatgpt = trustedClientConfig();
  if (chatgpt.clientIds.includes(clientId) || isTrustedRedirect(redirectUri, chatgpt.redirectOrigins)) return "chatgpt";
  return null;
}
