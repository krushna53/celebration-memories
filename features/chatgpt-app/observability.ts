import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { toolError } from "@/features/chatgpt-app/errors";

/**
 * One structured log line per tool call: correlation id, tool, duration,
 * outcome and a safe error category. Never logs arguments, tokens, the
 * Authorization header, guest contact details or media links — tool
 * arguments can hold couples' names and addresses.
 */

export interface ToolLogLine {
  type: "mcp_tool";
  requestId: string;
  tool: string;
  ms: number;
  outcome: "ok" | "error";
  code?: string;
}

/** Wraps a tool handler: logs the call, and turns an unexpected throw into a safe INTERNAL_ERROR. */
export function withToolLogging<A extends unknown[]>(tool: string, requestId: string, handler: (...args: A) => Promise<CallToolResult>) {
  return async (...args: A): Promise<CallToolResult> => {
    const started = Date.now();
    let result: CallToolResult;
    try {
      result = await handler(...args);
    } catch (err) {
      console.error(JSON.stringify({ type: "mcp_tool_exception", requestId, tool, name: err instanceof Error ? err.name : "unknown" }));
      result = toolError("INTERNAL_ERROR", "Something went wrong on EveryMoment's side. Please try again in a moment.");
    }
    const code = result.isError ? ((result.structuredContent as { error?: { code?: string } } | undefined)?.error?.code ?? "UNKNOWN") : undefined;
    const line: ToolLogLine = { type: "mcp_tool", requestId, tool, ms: Date.now() - started, outcome: result.isError ? "error" : "ok", ...(code ? { code } : {}) };
    console.info(JSON.stringify(line));
    return result;
  };
}

/**
 * Best-effort per-IP limit, per server instance (Netlify may run several,
 * so a determined caller can exceed it). Enough for the read-only public
 * tools; account-scoped write tools get a database-backed limit.
 */
export function createRateLimiter(limitPerMinute: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (key: string, now = Date.now()): boolean => {
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    entry.count += 1;
    return entry.count <= limitPerMinute;
  };
}
