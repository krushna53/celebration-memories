import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";

import { SITE_URL } from "@/lib/constants";
import { logoutSession } from "@/services/claude-sessions";
import { handleEveryMomentMessage } from "@/services/everymoment-mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

/**
 * The EveryMoment connector for Claude, for everyone:
 *   https://everymoment.in/api/mcp/everymoment
 * No secret in the URL: it does nothing until the person types
 * "everymoment login" in Claude and approves on the website, and then it
 * posts only to their own LinkedIn. (The owner-only connector with the
 * secret URL is app/api/mcp/[secret]/route.ts.)
 *
 * Streamable HTTP with a session id: we hand Claude an Mcp-Session-Id on
 * initialize, and it sends it back on every request; that's how a login
 * is tied to one Claude session. JSON replies only, no event stream.
 */

function siteUrl(request: NextRequest): string {
  // Local testing: send login links back to localhost, not the live site.
  return process.env.NODE_ENV === "development" ? request.nextUrl.origin : SITE_URL;
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const messages = Array.isArray(body) ? body : [body];
  const isInit = messages.some((m) => (m as { method?: string } | null)?.method === "initialize");

  const headerId = request.headers.get("mcp-session-id");
  const sessionId = isInit ? randomBytes(32).toString("base64url") : headerId && headerId.length <= 200 ? headerId : null;
  const ctx = { sessionId, siteUrl: siteUrl(request) };

  const replies = (await Promise.all(messages.map((m) => handleEveryMomentMessage(m, ctx)))).filter((r) => r !== null);
  const headers: Record<string, string> = isInit && sessionId ? { "mcp-session-id": sessionId } : {};
  if (!replies.length) return new Response(null, { status: 202, headers });
  return Response.json(Array.isArray(body) ? replies : replies[0], { headers });
}

export async function GET() {
  return new Response("Method not allowed", { status: 405, headers: { allow: "POST, DELETE" } });
}

/** Claude ends a session: forget its login. */
export async function DELETE(request: NextRequest) {
  const id = request.headers.get("mcp-session-id");
  if (id && id.length <= 200) await logoutSession(id);
  return new Response(null, { status: 204 });
}
