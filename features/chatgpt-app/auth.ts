import { isTrustedRedirect } from "@/features/chatgpt-app/config";

/**
 * Bearer-token check for /mcp. Tokens come from Supabase Auth's OAuth 2.1
 * server, signed with the project's JWT key. We don't verify the signature
 * ourselves: the project still signs with its legacy shared secret, and
 * Edge Functions rely on that (rotating to an asymmetric key is a separate
 * change). Instead Supabase Auth verifies the token (`getUser`) — which
 * also catches expiry, deleted or banned users and revoked connections —
 * and only then are the token's claims trusted.
 *
 * Pure apart from the injected `deps`, so it can be tested without a network.
 */

export interface VerifiedCaller {
  userId: string;
  email: string | null;
  clientId: string;
}

export interface VerifyDeps {
  issuer: string;
  /** Supabase Auth's view of the token's user, or null if it rejects the token. */
  getUser: (token: string) => Promise<{ id: string; email: string | null; isAnonymous: boolean } | null>;
  /** The OAuth client's registered redirect URIs, or null if there is no such client. */
  clientRedirectUris: (clientId: string) => Promise<string[] | null>;
  trusted: { clientIds: string[]; redirectOrigins: string[] };
  now?: () => number;
}

export type VerifyResult = { ok: true; caller: VerifiedCaller } | { ok: false; reason: string };

const MAX_TOKEN_LENGTH = 8192;

function decodeClaims(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const claims: unknown = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8"));
    return claims && typeof claims === "object" && !Array.isArray(claims) ? (claims as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Whether tokens from this OAuth client may call /mcp (see trustedClientConfig). */
export async function isTrustedClient(clientId: string, deps: Pick<VerifyDeps, "clientRedirectUris" | "trusted">): Promise<boolean> {
  if (deps.trusted.clientIds.includes(clientId)) return true;
  const uris = await deps.clientRedirectUris(clientId);
  return Boolean(uris?.length) && uris!.every((uri) => isTrustedRedirect(uri, deps.trusted.redirectOrigins));
}

export async function verifyAccessToken(token: string, deps: VerifyDeps): Promise<VerifyResult> {
  if (!token || token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: "malformed" };
  const claims = decodeClaims(token);
  if (!claims) return { ok: false, reason: "malformed" };

  // Cheap checks first; they're re-trusted only after Supabase Auth accepts the token below.
  const now = Math.floor((deps.now ?? Date.now)() / 1000);
  if (claims.iss !== deps.issuer) return { ok: false, reason: "issuer" };
  if (typeof claims.exp !== "number" || claims.exp <= now) return { ok: false, reason: "expired" };
  if (claims.role !== "authenticated" || claims.is_anonymous === true) return { ok: false, reason: "role" };
  // Only OAuth access tokens carry client_id — an ordinary website session token is refused.
  if (typeof claims.client_id !== "string" || !claims.client_id) return { ok: false, reason: "not_oauth" };
  if (typeof claims.sub !== "string") return { ok: false, reason: "subject" };

  const user = await deps.getUser(token);
  if (!user || user.isAnonymous || user.id !== claims.sub) return { ok: false, reason: "rejected" };
  if (!(await isTrustedClient(claims.client_id, deps))) return { ok: false, reason: "client" };

  return { ok: true, caller: { userId: user.id, email: user.email, clientId: claims.client_id } };
}

/** The WWW-Authenticate value that sends ChatGPT into account linking. */
export function bearerChallenge(resourceMetadataUrl: string, error: "invalid_token" | "insufficient_scope", description: string): string {
  return `Bearer resource_metadata="${resourceMetadataUrl}", error="${error}", error_description="${description}"`;
}
