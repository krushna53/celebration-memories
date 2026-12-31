import { randomUUID } from "node:crypto";

import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";

import { bearerChallenge, verifyAccessToken } from "@/features/chatgpt-app/auth";
import { RESOURCE_METADATA_URL } from "@/features/chatgpt-app/config";
import { createRateLimiter } from "@/features/chatgpt-app/observability";
import { createWeddingMcpServer } from "@/features/chatgpt-app/server";
import type { DemoWedding } from "@/features/chatgpt-app/templates";
import { SITE_URL } from "@/lib/constants";
import { chatgptVerifyDeps, getWeddingAccountSummary } from "@/services/chatgpt-app-auth";
import { listDemoEvents } from "@/services/demo-events";

/**
 * The EveryMoment Wedding MCP endpoint (Streamable HTTP), served at two addresses:
 *   /mcp           the ChatGPT app: public tools plus the account tool
 *   /mcp/weddings  the Claude connector: public tools only, no sign-in
 * Claude gets no account tool because Claude's OAuth clients belong to the
 * Event Mailer alone (features/mailer/mcp-oauth.ts), so it could never sign in here.
 *
 * Stateless: every POST builds a fresh server + transport and answers with
 * plain JSON (no SSE stream, no session id), which suits Netlify's
 * short-lived functions. GET/DELETE (stream resume, session end) aren't
 * offered, as the spec allows for a stateless server.
 *
 * Auth (/mcp only; /mcp/weddings ignores the header): no Authorization header = anonymous (public tools work; private
 * tools answer with a "connect your account" challenge). A Bearer token
 * that fails verification gets HTTP 401 + WWW-Authenticate, per the MCP
 * authorization spec. A valid one is handed to tools as authInfo.
 */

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

export async function handleWeddingMcp(request: Request, { account }: { account: boolean }): Promise<Response> {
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
  let authInfo: AuthInfo | undefined;
  const authorization = account ? request.headers.get("authorization") : null;
  if (authorization) {
    const token = /^Bearer (\S+)$/i.exec(authorization)?.[1] ?? "";
    let result;
    try {
      result = await verifyAccessToken(token, chatgptVerifyDeps());
    } catch {
      return json(503, "Sign-in could not be checked right now. Please try again.", { "retry-after": "5" });
    }
    if (!result.ok) {
      console.info(JSON.stringify({ type: "mcp_auth", requestId, outcome: "rejected", reason: result.reason }));
      return json(401, "Your EveryMoment connection has expired or isn't valid. Please reconnect.", {
        "www-authenticate": bearerChallenge(RESOURCE_METADATA_URL, "invalid_token", "Reconnect your EveryMoment account"),
      });
    }
    const { userId, email, clientId } = result.caller;
    authInfo = { token, clientId, scopes: [], extra: { userId, email } };
  }

  const server = createWeddingMcpServer({
    siteUrl: SITE_URL,
    requestId,
    demoWeddings,
    resourceMetadataUrl: RESOURCE_METADATA_URL,
    accountSummary: account ? getWeddingAccountSummary : null,
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(request, { parsedBody: body, authInfo });
    response.headers.set("x-request-id", requestId);
    return response;
  } finally {
    await server.close();
  }
}

export const methodNotAllowed = () => json(405, "Method not allowed.", { allow: "POST" });
