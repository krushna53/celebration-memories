import { handleWeddingMcp, methodNotAllowed } from "@/features/chatgpt-app/handler";

/** The Claude connector's MCP endpoint: wedding designs only, no sign-in. See features/chatgpt-app/handler.ts. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (request: Request) => handleWeddingMcp(request, { account: false });
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
