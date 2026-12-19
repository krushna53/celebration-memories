import { OAUTH_SCOPE } from "@/services/oauth-server";

/** Parsed, validated /oauth/authorize request (everything except checking the client exists). */
export interface AuthorizeRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  scope: string;
  resource: string | null;
  /** The original query without our own flags, for returning to this page. */
  query: string;
}

const OWN_FLAGS = ["approve", "li_connected", "li_error", "ig_connected", "ig_error"];

export function parseAuthorizeRequest(raw: URLSearchParams | Record<string, string | string[] | undefined>): AuthorizeRequest | { error: string } {
  const params =
    raw instanceof URLSearchParams
      ? new URLSearchParams(raw)
      : new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v[0] ?? "" : v]])));
  for (const f of OWN_FLAGS) params.delete(f);

  if (params.get("response_type") !== "code") return { error: "This login link is incomplete (response_type must be code)." };
  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  const codeChallenge = params.get("code_challenge");
  if (!clientId || !redirectUri) return { error: "This login link is incomplete. Start again from Claude." };
  if (!codeChallenge || params.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9\-_]{43}$/.test(codeChallenge)) {
    return { error: "This login link is missing its security check (PKCE). Start again from Claude." };
  }
  return {
    clientId,
    redirectUri,
    codeChallenge,
    state: params.get("state"),
    scope: OAUTH_SCOPE,
    resource: params.get("resource"),
    query: params.toString(),
  };
}

export function redirectWith(redirectUri: string, values: Record<string, string | null>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(values)) if (v !== null) u.searchParams.set(k, v);
  return u.toString();
}
