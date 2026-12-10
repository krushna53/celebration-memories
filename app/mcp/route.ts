import { randomUUID } from "node:crypto";

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import { createRateLimiter } from "@/features/chatgpt-app/observability";
import { createWeddingMcpServer } from "@/features/chatgpt-app/server";
import type { DemoWedding } from "@/features/chatgpt-app/templates";
import { SITE_URL } from "@/lib/constants";
import { listDemoEvents } from "@/services/demo-events";

/**
 * MCP endpoint for the EveryMoment Wedding ChatGPT app (Streamable HTTP).
 * Stateless: every POST builds a fresh server + transport and answers with
 * plain JSON (no SSE stream, no session id), which suits Netlify's
 * short-lived functions. GET/DELETE (stream resume, session end) aren't
 * offered, as the spec allows for a stateless server.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64 * 1024;
const allowRequest = createRateLimiter(Number(process.env.MCP_RATE_LIMIT) || 120);
/** Browser origins allowed to call /mcp (e.g. a local MCP Inspector). Server-to-server calls send no Origin. */
const allowedOrigins = new Set(
  (process.env.MCP_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
);

const json = (status: number, message: string, headers: Record<string, string> = {}) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status, headers: { "cache-control": "no-store", ...headers } });

let demoCache: { value: DemoWedding[]; until: number } | null = null;

/** The published sample weddings whose pages preview each design; cached per instance. */
async function demoWeddings(): Promise<DemoWedding[]> {
  if (demoCache && demoCache.until > Date.now()) return demoCache.value;
  const value = (await listDemoEvents()).filter((e) => e.category === "wedding").map((e) => ({ slug: e.slug, templateSlug: e.templateSlug }));
  demoCache = { value, until: Date.now() + (value.length ? 10 : 1) * 60_000 };
  return value;
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin && origin !== SITE_URL && !allowedOrigins.has(origin)) return json(403, "Origin not allowed.");

  const ip = request.headers.get("x-nf-client-connection-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!allowRequest(ip)) return json(429, "Too many requests. Please slow down.", { "retry-after": "60" });

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json(413, "Request too large.");
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return json(413, "Request too large.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }, { status: 400 });
  }

  const requestId = randomUUID();
  const server = createWeddingMcpServer({ siteUrl: SITE_URL, requestId, demoWeddings });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(request, { parsedBody: body });
    response.headers.set("x-request-id", requestId);
    return response;
  } finally {
    await server.close();
  }
}

const methodNotAllowed = () => json(405, "Method not allowed.", { allow: "POST" });
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
