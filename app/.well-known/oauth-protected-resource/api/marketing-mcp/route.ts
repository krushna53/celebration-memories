import { MARKETING_MCP_URL } from "@/features/admin/marketing/connector";
import { oauthIssuer } from "@/features/chatgpt-app/config";

export const dynamic = "force-static";

/** RFC 9728 metadata: tells Claude where to sign in for /api/marketing-mcp. */
export function GET(): Response {
  return Response.json(
    { resource: MARKETING_MCP_URL, authorization_servers: [oauthIssuer()], scopes_supported: ["email"], bearer_methods_supported: ["header"], resource_name: "EveryMoment Marketing" },
    { headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } },
  );
}
