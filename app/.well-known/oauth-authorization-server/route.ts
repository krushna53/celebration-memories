import { publicOrigin } from "@/lib/public-origin";
import { OAUTH_SCOPE } from "@/services/oauth-server";

export const dynamic = "force-dynamic";

/** OAuth server metadata (RFC 8414): tells Claude where to log in. See services/oauth-server.ts. */
export function GET(request: Request) {
  const origin = publicOrigin(request);
  return Response.json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/api/oauth/token`,
      registration_endpoint: `${origin}/api/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [OAUTH_SCOPE],
    },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
