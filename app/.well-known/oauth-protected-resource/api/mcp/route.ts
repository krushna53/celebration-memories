import { oauthIssuer } from "@/features/chatgpt-app/config";
import { MAILER_MCP_URL } from "@/features/mailer/mcp-oauth";
import { SITE_URL } from "@/lib/constants";

/**
 * RFC 9728 protected-resource metadata for the Event Mailer's Claude
 * connector (/api/mcp): tokens come from EveryMoment's Supabase Auth OAuth
 * server. Claude finds this URL in the 401's WWW-Authenticate header.
 */
export const dynamic = "force-static";

export function GET(): Response {
  return Response.json(
    {
      resource: MAILER_MCP_URL,
      authorization_servers: [oauthIssuer()],
      scopes_supported: ["email"],
      bearer_methods_supported: ["header"],
      resource_name: "EveryMoment Event Mailer",
      resource_documentation: SITE_URL,
      resource_policy_uri: `${SITE_URL}/privacy`,
      resource_tos_uri: `${SITE_URL}/terms`,
    },
    { headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } },
  );
}
