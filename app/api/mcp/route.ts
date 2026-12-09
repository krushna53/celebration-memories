import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { AUTOMATION_KINDS, type AutomationKind, type AutomationLogEntry, type MailerData } from "@/types/mailer";
import type { SocialPost } from "@/lib/mailer/social";
import { MailerError } from "@/features/mailer/repository/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getMailerMode } from "@/lib/mailer/mode";
import { todayIn, upcomingOccasions } from "@/lib/mailer/automations";
import { handleMcpMessage, McpToolError, type JsonRpcMessage, type McpDeps, type McpDraft, type McpEmailOutcome } from "@/lib/mailer/mcp";
import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { mailerTenantDoc } from "@/services/mailer-firestore";
import { listSocialAccounts } from "@/services/mailer/social-accounts";
import { appOrigin } from "@/services/mailer/live-call";
import { previewAutomationsLive, runAutomationsLive } from "@/services/mailer/live-mailer";
import { ensureSocialDrafts, listSocialPosts, publishSocialPost, updateSocialCaption } from "@/services/mailer/social-posts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Event Mailer as a Claude connector (lib/mailer/mcp.ts has the tools:
 * occasions, drafts, captions, publishing a draft and sending the day's
 * birthday/anniversary emails once the user confirms). Off unless both are set on the server:
 *
 *   MAILER_MCP_TOKEN        32+ random characters; the client sends
 *                           "Authorization: Bearer <token>"
 *   MAILER_MCP_ADMIN_EMAIL  the owner/client admin whose Mailer it reads
 *
 * Without them every request gets 404, so nothing is exposed by default.
 */

const MIN_TOKEN = 32;

function configured(): { token: string; email: string } | null {
  const token = process.env.MAILER_MCP_TOKEN?.trim() ?? "";
  const email = process.env.MAILER_MCP_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
  if (token.length < MIN_TOKEN || !email) return null;
  return { token, email };
}

function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function authorized(req: Request, token: string): boolean {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return !!match && sameSecret(match[1]!.trim(), token);
}

/** Browsers send an Origin; a page on another site must never reach this. */
function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

async function tenantFor(email: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("admins")
    .select("id, role")
    .ilike("email", email)
    .maybeSingle<{ id: string; role: string }>();
  if (error || !data || (data.role !== "owner" && data.role !== "client")) return null;
  return data.id;
}

function nameOf(c: { firstName: string; lastName: string }): string {
  return `${c.firstName} ${c.lastName}`.trim() || "(no name)";
}

function toDraft(p: SocialPost): McpDraft {
  const targets = Object.entries(p.targets);
  const errors = targets.filter(([, t]) => t?.status === "failed" && t.error).map(([network, t]) => `${network}: ${t!.error}`);
  return {
    id: p.id,
    date: p.date,
    kind: p.kind,
    people: p.celebrantNames,
    caption: p.caption,
    status: p.status,
    imageUrl: p.imageUrl ?? "",
    posted: Object.fromEntries(targets.filter(([, t]) => t?.status === "posted").map(([network, t]) => [network, t?.url ?? "posted"])),
    ...(errors.length ? { errors } : {}),
  };
}

/** Mailer's own messages (not connected, already posted…) go back to Claude as tool errors. */
async function shown<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof MailerError) throw new McpToolError(err.message);
    throw err;
  }
}

const kindLabel = (kind: AutomationKind): string => AUTOMATION_KINDS.find((k) => k.kind === kind)?.label ?? kind;

/** A run's log entries as names and counts — never the addresses they went to. */
function toOutcome(e: AutomationLogEntry): McpEmailOutcome {
  return {
    type: kindLabel(e.kind),
    name: e.contactName,
    status: e.status,
    ...(e.recipientCount !== undefined ? { recipients: e.recipientCount } : {}),
    ...(e.error ? { error: e.error } : {}),
  };
}

function depsFor(tenantId: string): McpDeps {
  const data = async (): Promise<MailerData | null> => {
    const snap = await mailerTenantDoc(tenantId).collection("mailer").doc("data").get();
    return snap.exists ? (JSON.parse(String(snap.get("json"))) as MailerData) : null;
  };
  return {
    today: () => todayIn(Date.now()),
    occasions: async (from, days) => {
      const d = await data();
      if (!d) return [];
      return upcomingOccasions(d.contacts, from, days).map((o) => ({
        date: o.date,
        occasion: o.kind,
        name: nameOf(o.contact),
        department: o.contact.department ?? "",
        ...(o.kind === "work_anniversary" ? { years: o.years } : {}),
      }));
    },
    drafts: (date) => shown(async () => (await listSocialPosts(tenantId, date)).map(toDraft)),
    prepare: (date) =>
      shown(async () => {
        const d = await data();
        if (!d) throw new MailerError("Add your contacts in the Mailer first.");
        return (await ensureSocialDrafts(tenantId, d, date)).filter((p) => p.status !== "dismissed").map(toDraft);
      }),
    updateCaption: (id, caption) => shown(async () => toDraft(await updateSocialCaption(tenantId, id, caption))),
    publish: (id, networks) =>
      shown(async () => {
        const accounts = await listSocialAccounts(tenantId);
        for (const n of networks) {
          if (!accounts.find((a) => a.provider === n)?.connected) throw new MailerError(`Connect ${n === "linkedin" ? "LinkedIn" : "Instagram"} first (Event Mailer → Instagram Settings / Social posts).`);
        }
        return toDraft(await publishSocialPost(tenantId, id, networks));
      }),
    previewEmails: (date) =>
      shown(async () => {
        const p = await previewAutomationsLive(tenantId, date);
        return {
          date: p.date,
          workingDay: p.workingDay,
          nextWorkingDay: p.nextWorkingDay,
          note: p.note,
          personal: p.personal.filter((x) => x.count > 0).map((x) => ({ type: kindLabel(x.kind), count: x.count, names: x.names })),
          announcements: p.announcements.map((a) => ({
            type: kindLabel(a.kind),
            celebrating: a.celebrants.map((c) => c.name),
            recipients: a.recipientCount,
            alreadySent: a.alreadySent,
          })),
        };
      }),
    sendEmails: (date, parts) =>
      shown(async () => {
        const result = await runAutomationsLive(tenantId, {
          date,
          origin: await appOrigin(),
          parts: { personal: parts !== "announcements", announcements: parts !== "personal" },
        });
        return result.entries.map(toOutcome);
      }),
  };
}

const notFound = () => new NextResponse("Not found", { status: 404 });
const rpcError = (status: number, code: number, message: string) =>
  NextResponse.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status });

export async function POST(req: Request): Promise<Response> {
  const config = configured();
  if (!config) return notFound();
  if (!originAllowed(req)) return rpcError(403, -32000, "Forbidden origin");
  if (!authorized(req, config.token)) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="everymoment-mailer"' } },
    );
  }
  if (getMailerMode() !== "live" || configuredBackendName() !== "firestore") {
    return rpcError(503, -32002, "The Event Mailer connector works in live mode only.");
  }
  const tenantId = await tenantFor(config.email);
  if (!tenantId) return rpcError(403, -32003, "MAILER_MCP_ADMIN_EMAIL isn't an owner/client admin.");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return rpcError(400, -32700, "Parse error");
  }

  const deps = depsFor(tenantId);
  const run = async (m: unknown) => {
    try {
      return await handleMcpMessage(m as JsonRpcMessage, deps);
    } catch (err) {
      console.error("[mcp] tool failed", { name: (err as Error)?.name, message: (err as Error)?.message });
      const id = (m as JsonRpcMessage)?.id;
      return { jsonrpc: "2.0" as const, id: typeof id === "string" || typeof id === "number" ? id : null, error: { code: -32603, message: "Internal error" } };
    }
  };

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > 20) return rpcError(400, -32600, "Invalid request");
    const replies = (await Promise.all(body.map(run))).filter((r) => r !== null);
    return replies.length ? NextResponse.json(replies) : new NextResponse(null, { status: 202 });
  }
  const one = await run(body);
  return one ? NextResponse.json(one) : new NextResponse(null, { status: 202 });
}

/** No server-to-client stream; JSON responses only. */
export async function GET(): Promise<Response> {
  if (!configured()) return notFound();
  return new NextResponse("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE(): Promise<Response> {
  if (!configured()) return notFound();
  return new NextResponse("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}
