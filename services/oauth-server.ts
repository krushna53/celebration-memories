import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * "Log in once" for the EveryMoment connector in Claude: a small OAuth 2.1
 * authorization server (authorization code + PKCE, refresh tokens,
 * dynamic client registration), the standard way Claude connectors log
 * in. Claude Code opens the browser once, the person signs in on
 * EveryMoment and connects LinkedIn, and Claude Code keeps the tokens and
 * renews them silently, so it never asks again until they log out.
 *
 * Stored in Supabase with the rest of the logins (each user's LinkedIn
 * token is in Firebase, see services/social-connections.ts). Codes and
 * tokens are stored only as SHA-256 hashes, so a leak exposes nothing usable.
 *   oauth_clients   registered apps (Claude Code, Claude app)
 *   oauth_codes     one-time login codes, 5 minutes
 *   oauth_tokens    access (1 hour) and refresh (90 days) tokens
 */

export const ACCESS_TOKEN_TTL_S = 60 * 60;
const REFRESH_TOKEN_TTL_MS = 90 * 86_400_000;
const CODE_TTL_MS = 5 * 60_000;
export const OAUTH_SCOPE = "everymoment";

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const random = (bytes = 32) => randomBytes(bytes).toString("base64url");
const nowIso = () => new Date().toISOString();

export interface OAuthClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  createdAt: string;
}

function isLoopback(u: URL): boolean {
  return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]");
}

/** Redirect URIs a client may register: https anywhere, or http on this computer (Claude Code's local callback). */
export function isAllowedRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 500) return false;
  try {
    const u = new URL(raw);
    return !u.hash && (u.protocol === "https:" || isLoopback(u));
  } catch {
    return false;
  }
}

/** Exact match, except loopback URIs may use any port (RFC 8252: the app picks a free port each time). */
export function redirectMatches(client: OAuthClient, redirectUri: string): boolean {
  if (client.redirectUris.includes(redirectUri)) return true;
  try {
    const asked = new URL(redirectUri);
    if (!isLoopback(asked)) return false;
    return client.redirectUris.some((r) => {
      const reg = new URL(r);
      return isLoopback(reg) && reg.hostname === asked.hostname && reg.pathname === asked.pathname;
    });
  } catch {
    return false;
  }
}

export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ── Clients (dynamic registration) ───────────────────────────────────────

export async function registerClient(input: { redirectUris: unknown; clientName: unknown }): Promise<OAuthClient | { error: string }> {
  const uris = Array.isArray(input.redirectUris) ? input.redirectUris : [];
  if (!uris.length || uris.length > 10 || !uris.every(isAllowedRedirectUri)) {
    return { error: "redirect_uris must be 1–10 https URLs or http://localhost URLs." };
  }
  const client: OAuthClient = {
    clientId: random(18),
    clientName: typeof input.clientName === "string" && input.clientName.trim() ? input.clientName.trim().slice(0, 80) : "Claude",
    redirectUris: uris as string[],
    createdAt: nowIso(),
  };
  const { error } = await supabaseAdmin()
    .from("oauth_clients")
    .insert({ client_id: client.clientId, client_name: client.clientName, redirect_uris: client.redirectUris, created_at: client.createdAt });
  if (error) throw new Error(`oauth_clients insert: ${error.message}`);
  return client;
}

export async function getClient(clientId: string | null | undefined): Promise<OAuthClient | null> {
  if (!clientId || clientId.length > 100) return null;
  const { data, error } = await supabaseAdmin()
    .from("oauth_clients")
    .select("client_id, client_name, redirect_uris, created_at")
    .eq("client_id", clientId)
    .maybeSingle<{ client_id: string; client_name: string; redirect_uris: string[]; created_at: string }>();
  if (error) console.error("oauth client read failed:", error.message);
  return data ? { clientId: data.client_id, clientName: data.client_name, redirectUris: data.redirect_uris, createdAt: data.created_at } : null;
}

// ── Authorization codes ──────────────────────────────────────────────────

interface CodeDoc {
  clientId: string;
  userId: string;
  displayName: string | null;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  resource: string | null;
  expiresAt: string;
}

export async function createAuthCode(input: Omit<CodeDoc, "expiresAt">): Promise<string> {
  const code = random();
  const { error } = await supabaseAdmin()
    .from("oauth_codes")
    .insert({
      id: sha256(code),
      client_id: input.clientId,
      user_id: input.userId,
      display_name: input.displayName,
      redirect_uri: input.redirectUri,
      code_challenge: input.codeChallenge,
      scope: input.scope,
      resource: input.resource,
      expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    });
  if (error) throw new Error(`oauth_codes insert: ${error.message}`);
  return code;
}

interface CodeRow {
  client_id: string;
  user_id: string;
  display_name: string | null;
  redirect_uri: string;
  code_challenge: string;
  scope: string;
  resource: string | null;
  expires_at: string;
}

interface TokenRow {
  type: "access" | "refresh";
  client_id: string;
  user_id: string;
  display_name: string | null;
  scope: string;
  resource: string | null;
  family_id: string;
  expires_at: string;
}

const tokenFromRow = (r: TokenRow): TokenDoc => ({
  type: r.type,
  clientId: r.client_id,
  userId: r.user_id,
  displayName: r.display_name,
  scope: r.scope,
  resource: r.resource,
  familyId: r.family_id,
  expiresAt: r.expires_at,
  createdAt: "",
});

// ── Tokens ───────────────────────────────────────────────────────────────

interface TokenDoc {
  type: "access" | "refresh";
  clientId: string;
  userId: string;
  displayName: string | null;
  scope: string;
  resource: string | null;
  familyId: string;
  expiresAt: string;
  createdAt: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

type Grant = { ok: true; tokens: TokenResponse } | { ok: false; error: "invalid_grant" | "invalid_request" | "invalid_client"; description: string };

async function issueTokens(base: Omit<TokenDoc, "type" | "expiresAt" | "createdAt">): Promise<TokenResponse> {
  const access = random();
  const refresh = random();
  const row = (type: "access" | "refresh", ttlMs: number, token: string) => ({
    id: sha256(token),
    type,
    client_id: base.clientId,
    user_id: base.userId,
    display_name: base.displayName,
    scope: base.scope,
    resource: base.resource,
    family_id: base.familyId,
    expires_at: new Date(Date.now() + ttlMs).toISOString(),
    created_at: nowIso(),
  });
  const { error } = await supabaseAdmin()
    .from("oauth_tokens")
    .insert([row("access", ACCESS_TOKEN_TTL_S * 1000, access), row("refresh", REFRESH_TOKEN_TTL_MS, refresh)]);
  if (error) throw new Error(`oauth_tokens insert: ${error.message}`);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_S, refresh_token: refresh, scope: base.scope };
}

/** authorization_code grant: one-time code + PKCE verifier → tokens. */
export async function exchangeAuthCode(input: { code: string; clientId: string; redirectUri: string; codeVerifier: string }): Promise<Grant> {
  if (!input.code || !input.clientId || !input.redirectUri || !input.codeVerifier) {
    return { ok: false, error: "invalid_request", description: "code, client_id, redirect_uri and code_verifier are required." };
  }
  // Delete-and-return in one statement, so a code can only ever be used once.
  const { data: rows } = await supabaseAdmin().from("oauth_codes").delete().eq("id", sha256(input.code)).select("*");
  const r = (rows as CodeRow[] | null)?.[0];
  const doc: CodeDoc | null = r
    ? {
        clientId: r.client_id,
        userId: r.user_id,
        displayName: r.display_name,
        redirectUri: r.redirect_uri,
        codeChallenge: r.code_challenge,
        scope: r.scope,
        resource: r.resource,
        expiresAt: r.expires_at,
      }
    : null;
  if (!doc) return { ok: false, error: "invalid_grant", description: "The code is invalid or was already used." };
  if (new Date(doc.expiresAt).getTime() <= Date.now()) return { ok: false, error: "invalid_grant", description: "The code has expired." };
  if (doc.clientId !== input.clientId || doc.redirectUri !== input.redirectUri) {
    return { ok: false, error: "invalid_grant", description: "The code was issued to a different client or redirect_uri." };
  }
  if (!pkceMatches(input.codeVerifier, doc.codeChallenge)) return { ok: false, error: "invalid_grant", description: "PKCE verification failed." };

  return {
    ok: true,
    tokens: await issueTokens({
      clientId: doc.clientId,
      userId: doc.userId,
      displayName: doc.displayName,
      scope: doc.scope,
      resource: doc.resource,
      familyId: random(16),
    }),
  };
}

/** refresh_token grant: rotates the refresh token (the old one stops working). */
export async function refreshTokens(input: { refreshToken: string; clientId: string }): Promise<Grant> {
  if (!input.refreshToken || !input.clientId) return { ok: false, error: "invalid_request", description: "refresh_token and client_id are required." };
  // Delete-and-return in one statement: each refresh token works exactly once (rotation).
  const { data: rows } = await supabaseAdmin()
    .from("oauth_tokens")
    .delete()
    .eq("id", sha256(input.refreshToken))
    .eq("type", "refresh")
    .select("*");
  const r = (rows as TokenRow[] | null)?.[0];
  const doc = r ? tokenFromRow(r) : null;
  if (!doc) return { ok: false, error: "invalid_grant", description: "The refresh token is invalid or was already used." };
  if (new Date(doc.expiresAt).getTime() <= Date.now()) return { ok: false, error: "invalid_grant", description: "The refresh token has expired." };
  if (doc.clientId !== input.clientId) return { ok: false, error: "invalid_grant", description: "The refresh token belongs to a different client." };

  const { type: _type, expiresAt: _exp, createdAt: _created, ...base } = doc;
  return { ok: true, tokens: await issueTokens(base) };
}

export interface AccessGrant {
  userId: string;
  displayName: string | null;
  familyId: string;
}

/** Checks a Bearer token from Claude; null if missing, wrong, expired or revoked. */
export async function verifyAccessToken(token: string | null): Promise<AccessGrant | null> {
  if (!token || token.length > 200) return null;
  const { data, error } = await supabaseAdmin()
    .from("oauth_tokens")
    .select("type, user_id, display_name, family_id, expires_at")
    .eq("id", sha256(token))
    .maybeSingle<{ type: string; user_id: string; display_name: string | null; family_id: string; expires_at: string }>();
  if (error) console.error("oauth token check failed:", error.message);
  if (!data || data.type !== "access" || new Date(data.expires_at).getTime() <= Date.now()) return null;
  return { userId: data.user_id, displayName: data.display_name, familyId: data.family_id };
}

/** Logs a Claude login out: deletes its access and refresh tokens. */
export async function revokeFamily(familyId: string): Promise<void> {
  const { error } = await supabaseAdmin().from("oauth_tokens").delete().eq("family_id", familyId);
  if (error) console.error("oauth revoke failed:", error.message);
}
