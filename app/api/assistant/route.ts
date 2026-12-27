import { NextResponse } from "next/server";

import { chatRequestSchema } from "@/lib/assistant/chat";
import { getClientIp, hashIp } from "@/lib/ip-hash";
import { allowAssistantRequest, answer } from "@/services/assistant";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY = 60_000;

/** The website assistant. Public, so it only answers its own pages and is rate limited (services/assistant.ts). */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const raw = await request.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "too_long" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  try {
    if (!(await allowAssistantRequest(hashIp(getClientIp(request.headers))))) return NextResponse.json({ error: "busy" }, { status: 429 });
    return NextResponse.json(await answer(parsed.data.messages));
  } catch (err) {
    // Never the visitor's words: only what went wrong.
    console.error("[assistant] couldn't answer", (err as Error)?.name, err instanceof SyntaxError ? "unreadable reply" : (err as { status?: number })?.status ?? "");
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
