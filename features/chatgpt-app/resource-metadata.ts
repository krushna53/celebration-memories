import { MCP_URL, OAUTH_SCOPES, oauthIssuer } from "@/features/chatgpt-app/config";
import { SITE_URL } from "@/lib/constants";

/**
 * RFC 9728 protected-resource metadata for /mcp: tells ChatGPT that
 * EveryMoment's Supabase Auth issues the tokens /mcp accepts. Served at both
 * /.well-known/oauth-protected-resource/mcp (path-suffixed, per the RFC) and
 * the root /.well-known/oauth-protected-resource.
 */
export function protectedResourceMetadataResponse(): Response {
  return Response.json(
    {
      resource: MCP_URL,
      authorization_servers: [oauthIssuer()],
      scopes_supported: OAUTH_SCOPES,
      bearer_methods_supported: ["header"],
      resource_name: "EveryMoment Wedding",
      resource_documentation: SITE_URL,
      resource_policy_uri: `${SITE_URL}/privacy`,
      resource_tos_uri: `${SITE_URL}/terms`,
    },
    { headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } },
  );
}
