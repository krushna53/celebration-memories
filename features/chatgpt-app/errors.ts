import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/**
 * Error categories every ChatGPT app tool reports. The message is what the
 * user may see — never a stack trace, SQL error, token or internal id;
 * technical detail goes to the server log only (observability.ts).
 */
export type ToolErrorCode =
  | "AUTH_REQUIRED"
  | "ACCESS_DENIED"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "FEATURE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export function toolError(code: ToolErrorCode, message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
    structuredContent: { error: { code, message } },
  };
}

export function toolResult<T extends Record<string, unknown>>(data: T, summary: string): CallToolResult {
  return { content: [{ type: "text", text: summary }], structuredContent: data };
}
