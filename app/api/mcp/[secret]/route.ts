import { timingSafeEqual } from "node:crypto";

import { handleMcpMessage } from "@/services/social-share-mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

/**
 * EveryMoment Social Share — a custom MCP connector for Claude.
 *
 * Add https://<site>/api/mcp/<SOCIAL_MCP_SECRET> as a custom connector in
 * Claude (Settings → Connectors). The secret in the URL is the only
 * credential, so keep the URL private; change SOCIAL_MCP_SECRET to revoke
 * it. With the env var unset the endpoint is off (404).
 *
 * Stateless Streamable HTTP: every POST carries one JSON-RPC message (or
 * a batch) and gets a JSON reply; no sessions, no server-sent events.
 */

function authorized(secret: string): boolean {
  const expected = process.env.SOCIAL_MCP_SECRET?.trim();
  if (!expected || expected.length < 32) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** In production a wrong or missing secret is a plain 404. Locally it says why, to make setup easier. */
function notFound(): Response {
  if (process.env.NODE_ENV !== "production") {
    const expected = process.env.SOCIAL_MCP_SECRET?.trim();
    const why = !expected
      ? "SOCIAL_MCP_SECRET is not set on this server (add it to .env and restart npm run dev)."
      : expected.length < 32
        ? `SOCIAL_MCP_SECRET on this server is only ${expected.length} characters; it needs 32 or more.`
        : `The secret in the URL doesn't match SOCIAL_MCP_SECRET on this server (server value starts with "${expected.slice(0, 4)}", ${expected.length} chars).`;
    return new Response(`Not found: ${why}`, { status: 404 });
  }
  return new Response("Not found", { status: 404 });
}

export async function POST(request: Request, { params }: { params: Promise<{ secret: string }> }) {
  if (!authorized((await params).secret)) return notFound();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }

  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.map(handleMcpMessage))).filter((r) => r !== null);
    return replies.length ? Response.json(replies) : new Response(null, { status: 202 });
  }
  const reply = await handleMcpMessage(body);
  return reply ? Response.json(reply) : new Response(null, { status: 202 });
}

// No server-sent event stream and no sessions in this stateless server.
export async function GET(_request: Request, { params }: { params: Promise<{ secret: string }> }) {
  if (!authorized((await params).secret)) return notFound();
  return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ secret: string }> }) {
  if (!authorized((await params).secret)) return notFound();
  return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
}
