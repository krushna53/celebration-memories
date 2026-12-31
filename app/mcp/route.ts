import { handleWeddingMcp, methodNotAllowed } from "@/features/chatgpt-app/handler";

/** The ChatGPT app's MCP endpoint, with account linking. See features/chatgpt-app/handler.ts. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (request: Request) => handleWeddingMcp(request, { account: true });
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
