import { NextResponse } from "next/server";

import { bearerChallenge, verifyAccessToken } from "@/features/chatgpt-app/auth";
import { MARKETING_RESOURCE_METADATA_URL } from "@/features/admin/marketing/connector";
import type { JsonRpcMessage } from "@/lib/mailer/mcp";
import { handleMarketingMessage } from "@/lib/marketing/mcp";
import { mailerVerifyDeps } from "@/services/chatgpt-app-auth";
import { mailerAdmin } from "@/services/mailer/mcp-consent";
import { marketingRpc, quoteIsLive } from "@/services/marketing";
import { reelVideoLink } from "@/services/template-reels";

/**
 * The marketing manager as a Claude connector (tools: lib/marketing/mcp.ts). Same sign-in as the Event
 * Mailer's connector: Supabase Auth's OAuth server, Claude's clients only. Here the signed-in account
 * must also be the platform owner, checked on every call.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 256 * 1024;
const rpcError = (status: number, code: number, message: string) => NextResponse.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status });

function challenge(hadToken: boolean) {
  const header = hadToken
    ? bearerChallenge(MARKETING_RESOURCE_METADATA_URL, "invalid_token", "Sign in to EveryMoment again.")
    : `Bearer resource_metadata="${MARKETING_RESOURCE_METADATA_URL}"`;
  return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } }, { status: 401, headers: { "WWW-Authenticate": header, "cache-control": "no-store" } });
}

export async function POST(req: Request): Promise<Response> {
  // Server-to-server only: a browser always sends an Origin.
  if (req.headers.get("origin")) return rpcError(403, -32000, "Forbidden origin");
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim();
  if (!token) return challenge(false);
  const result = await verifyAccessToken(token, mailerVerifyDeps()).catch(() => null);
  if (!result) return rpcError(503, -32004, "Couldn't check the sign-in right now. Try again in a minute.");
  if (!result.ok) return challenge(true);
  if ((await mailerAdmin(result.caller.userId))?.role !== "owner") return rpcError(403, -32003, "Only the EveryMoment platform owner can use this connector.");

  const raw = await req.text();
  if (raw.length > MAX_BODY) return rpcError(413, -32600, "Request too large");
  let message: JsonRpcMessage;
  try {
    message = JSON.parse(raw) as JsonRpcMessage;
  } catch {
    return rpcError(400, -32700, "Parse error");
  }
  if (Array.isArray(message)) return rpcError(400, -32600, "Batches aren't supported");
  try {
    const reply = await handleMarketingMessage(message, { rpc: marketingRpc, quoteIsLive, reelVideo: reelVideoLink });
    return reply ? NextResponse.json(reply) : new NextResponse(null, { status: 202 });
  } catch (error) {
    console.error("[marketing-mcp] failed", error instanceof Error ? error.message : error);
    return rpcError(500, -32603, "Internal error");
  }
}

const notAllowed = () => new NextResponse("Method not allowed", { status: 405, headers: { Allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
