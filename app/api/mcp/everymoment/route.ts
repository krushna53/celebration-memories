import { MCP_PATH, publicOrigin } from "@/lib/public-origin";
import { verifyAccessToken } from "@/services/oauth-server";
import { handleEveryMomentMessage } from "@/services/everymoment-mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

/**
 * The EveryMoment connector for Claude, for everyone:
 *   https://everymoment.in/api/mcp/everymoment
 *
 * Every request must carry the person's login pass (Authorization: Bearer).
 * Without one we answer 401 and point Claude at our login metadata; Claude
 * then opens EveryMoment's sign-in in the browser ONCE, keeps the pass and
 * renews it by itself (services/oauth-server.ts). Posts go to that person's
 * own LinkedIn. (The owner-only secret-URL connector is app/api/mcp/[secret].)
 */

function unauthorized(request: Request) {
  const metadata = `${publicOrigin(request)}/.well-known/oauth-protected-resource${MCP_PATH}`;
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Sign in to EveryMoment to use this connector." } },
    { status: 401, headers: { "www-authenticate": `Bearer realm="EveryMoment", resource_metadata="${metadata}"` } },
  );
}

export async function POST(request: Request) {
  const auth = request.headers.get("authorization");
  const token = auth?.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : null;
  const user = await verifyAccessToken(token);
  if (!user) return unauthorized(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const ctx = { user, siteUrl: publicOrigin(request) };
  const messages = Array.isArray(body) ? body : [body];
  const replies = (await Promise.all(messages.map((m) => handleEveryMomentMessage(m, ctx)))).filter((r) => r !== null);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? replies : replies[0]);
}

export async function GET() {
  return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 204 });
}
