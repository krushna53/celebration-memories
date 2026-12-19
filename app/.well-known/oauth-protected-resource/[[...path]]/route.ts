import { MCP_PATH, publicOrigin } from "@/lib/public-origin";
import { OAUTH_SCOPE } from "@/services/oauth-server";

export const dynamic = "force-dynamic";

/**
 * Protected resource metadata (RFC 9728) for the EveryMoment connector:
 * served at /.well-known/oauth-protected-resource and
 * /.well-known/oauth-protected-resource/api/mcp/everymoment.
 */
export function GET(request: Request) {
  const origin = publicOrigin(request);
  return Response.json(
    {
      resource: `${origin}${MCP_PATH}`,
      authorization_servers: [origin],
      scopes_supported: [OAUTH_SCOPE],
      bearer_methods_supported: ["header"],
      resource_name: "EveryMoment",
    },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
