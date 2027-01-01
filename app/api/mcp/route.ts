import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { AUTOMATION_KINDS, type AutomationKind, type AutomationLogEntry, type MailerData } from "@/types/mailer";
import type { SocialPost } from "@/lib/mailer/social";
import { MailerError } from "@/features/mailer/repository/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getMailerMode } from "@/lib/mailer/mode";
import { todayIn, upcomingOccasions } from "@/lib/mailer/automations";
import { handleMcpMessage, McpToolError, type JsonRpcMessage, type McpDeps, type McpDraft, type McpEmailOutcome, type McpSenderCheck } from "@/lib/mailer/mcp";
import { leftOutOfPosts } from "@/lib/mailer/privacy";
import { canSendWith, EMAIL_CONFIG_STATE_LABELS, emailConfigState } from "@/lib/mailer/email-config/status";
import {
  checkEmailConfigDomain,
  EmailConfigError,
  listEmailConfigs,
  sendEmailConfigTestEmail,
  testEmailConfigConnection,
} from "@/services/mailer-email-config/store";
import { EmailDeliveryError } from "@/services/mailer-email-config/transport";
import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { mailerTenantDoc } from "@/services/mailer-firestore";
import { listSocialAccounts } from "@/services/mailer/social-accounts";
import { appOrigin } from "@/services/mailer/live-call";
import { previewAutomationsLive, runAutomationsLive } from "@/services/mailer/live-mailer";
import { ensureSocialDrafts, listSocialPosts, publishSocialPost, updateSocialCaption } from "@/services/mailer/social-posts";
import { bearerChallenge, verifyAccessToken } from "@/features/chatgpt-app/auth";
import { MAILER_RESOURCE_METADATA_URL } from "@/features/mailer/mcp-oauth";
import { mailerVerifyDeps } from "@/services/chatgpt-app-auth";
import { mailerAdmin, type MailerAdmin } from "@/services/mailer/mcp-consent";
import { mailerAllowed } from "@/services/mailer/access";
import { mailerTermsProblem } from "@/services/mailer/terms-gate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Event Mailer as a Claude connector (lib/mailer/mcp.ts has the tools:
 * occasions, drafts, captions, publishing a draft and sending the day's
 * birthday/anniversary emails once the user confirms). Two ways in:
 *
 * 1. OAuth (claude.ai, Claude Desktop/mobile "Add custom connector"): a
 *    401 points Claude at /.well-known/oauth-protected-resource/api/mcp;
 *    the user signs in to EveryMoment and allows Claude on /oauth/consent;
 *    Supabase Auth's OAuth server issues the token. Only tokens of Claude's
 *    OAuth clients are accepted (features/mailer/mcp-oauth.ts), and the
 *    Mailer used is the signed-in user's own — they must be an owner or
 *    client admin.
 * 2. A fixed token for local tools (Claude Code, scripts/agents/mailer-mcp.cjs),
 *    only when both are set on the server:
 *      MAILER_MCP_TOKEN        32+ random characters; the client sends
 *                              "Authorization: Bearer <token>"
 *      MAILER_MCP_ADMIN_EMAIL  the owner/client admin whose Mailer it uses
 */

const MIN_TOKEN = 32;

function fixedToken(): { token: string; email: string } | null {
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

function bearerOf(req: Request): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  return match ? match[1]!.trim() : null;
}

/** 401 that starts Claude's OAuth flow (MCP authorization spec / RFC 9728). */
function challenge(hadToken: boolean): Response {
  const header = hadToken
    ? bearerChallenge(MAILER_RESOURCE_METADATA_URL, "invalid_token", "Sign in to EveryMoment again.")
    : `Bearer resource_metadata="${MAILER_RESOURCE_METADATA_URL}"`;
  return NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } },
    { status: 401, headers: { "WWW-Authenticate": header, "cache-control": "no-store" } },
  );
}

type Caller = { admin: MailerAdmin } | { error: Response };

/** Who is calling, as the Mailer tenant (admin id) whose data the tools use. */
async function callerOf(req: Request): Promise<Caller> {
  const token = bearerOf(req);
  if (!token) return { error: challenge(false) };

  const fixed = fixedToken();
  if (fixed && sameSecret(token, fixed.token)) {
    const admin = await adminByEmail(fixed.email);
    return admin ? { admin } : { error: rpcError(403, -32003, "MAILER_MCP_ADMIN_EMAIL isn't an owner/client admin.") };
  }

  let result: Awaited<ReturnType<typeof verifyAccessToken>>;
  try {
    result = await verifyAccessToken(token, mailerVerifyDeps());
  } catch {
    return { error: rpcError(503, -32004, "Couldn't check the sign-in right now. Try again in a minute.") };
  }
  if (!result.ok) return { error: challenge(true) };
  const admin = await mailerAdmin(result.caller.userId);
  if (!admin) return { error: rpcError(403, -32003, "This EveryMoment account isn't an Event Mailer admin. Sign in with your company's Mailer account.") };
  return { admin };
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

async function adminByEmail(email: string): Promise<MailerAdmin | null> {
  const { data, error } = await supabaseAdmin()
    .from("admins")
    .select("id, role")
    .ilike("email", email)
    .maybeSingle<{ id: string; role: string }>();
  if (error || !data || !(await mailerAllowed(data).catch(() => false))) return null;
  return { id: data.id, role: data.role as MailerAdmin["role"] };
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

/**
 * Checks one sender the way Email Settings does: login → test email →
 * domain records, stopping at the first step that fails. The tenant is the
 * caller's own; a sender id from another company isn't found.
 */
async function verifySender(tenantId: string, senderId: string, recipient: string): Promise<McpSenderCheck> {
  const current = async () => (await listEmailConfigs(tenantId)).find((c) => c.id === senderId) ?? null;
  if (!(await current())) throw new McpToolError("That sender doesn't exist. Run check_connections to see the sender ids.");
  const steps: McpSenderCheck["steps"] = [];
  const step = async (label: string, run: () => Promise<{ ok: boolean; message: string }>): Promise<boolean> => {
    try {
      const r = await run();
      steps.push({ step: label, ok: r.ok, message: r.message });
      return r.ok;
    } catch (err) {
      if (err instanceof EmailConfigError || err instanceof EmailDeliveryError) {
        steps.push({ step: label, ok: false, message: err.message });
        return false;
      }
      throw err;
    }
  };
  const loggedIn = await step("Mail server login", () => testEmailConfigConnection(tenantId, tenantId, senderId));
  const sent = loggedIn && (await step(`Test email to ${recipient}`, () => sendEmailConfigTestEmail(tenantId, tenantId, senderId, recipient)));
  if (sent) {
    await step("Domain records (SPF/DKIM/DMARC)", async () => {
      const view = await checkEmailConfigDomain(tenantId, tenantId, senderId);
      const ok = view.domainCheck?.overall === "verified";
      return {
        ok,
        message: ok
          ? "SPF, DKIM and DMARC are in place."
          : "Not all set up yet — sending works, but emails may land in spam. Email Settings shows the DNS records to add.",
      };
    });
  }
  const view = await current();
  if (!view) throw new McpToolError("That sender was removed while checking it.");
  return { steps, status: EMAIL_CONFIG_STATE_LABELS[emailConfigState(view)].label, canSend: canSendWith(view).ok };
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
        const posts = await ensureSocialDrafts(tenantId, d, date);
        return { drafts: posts.filter((p) => p.status !== "dismissed").map(toDraft), leftOut: leftOutOfPosts(d, date).map((p) => p.name) };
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
    connections: async () => {
      const [accounts, senders, origin] = await Promise.all([listSocialAccounts(tenantId), listEmailConfigs(tenantId), appOrigin()]);
      return {
        social: accounts.map((a) => ({ network: a.provider, configured: a.configured, connected: a.connected, account: a.name, expiresAt: a.expiresAt })),
        senders: senders.map((c) => {
          const state = EMAIL_CONFIG_STATE_LABELS[emailConfigState(c)];
          return {
            id: c.id,
            label: c.label,
            senderName: c.senderName,
            fromEmail: c.fromEmail,
            isDefault: c.isDefault,
            status: state.label,
            help: state.help,
            canSend: canSendWith(c).ok,
          };
        }),
        emailSettingsUrl: `${origin}/admin/mailer/email-settings`,
      };
    },
    // `for` lets the connect route refuse when the browser is signed in as a different company.
    connectLink: async (network) => `${await appOrigin()}/api/mailer/social/connect/${network}?for=${encodeURIComponent(tenantId)}`,
    verifySender: (senderId, recipient) => verifySender(tenantId, senderId, recipient),
  };
}

const rpcError = (status: number, code: number, message: string) =>
  NextResponse.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status });

export async function POST(req: Request): Promise<Response> {
  if (!originAllowed(req)) return rpcError(403, -32000, "Forbidden origin");
  const caller = await callerOf(req);
  if ("error" in caller) return caller.error;
  if (getMailerMode() !== "live" || configuredBackendName() !== "firestore") {
    return rpcError(503, -32002, "The Event Mailer connector works in live mode only.");
  }
  const tenantId = caller.admin.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return rpcError(400, -32700, "Parse error");
  }

  const deps = depsFor(tenantId);
  // Listing the tools is fine; using one needs the company's agreement to the terms.
  const isCall = (m: unknown) => (m as JsonRpcMessage | null)?.method === "tools/call";
  const terms = (Array.isArray(body) ? body : [body]).some(isCall) ? await mailerTermsProblem(caller.admin) : null;
  const run = async (m: unknown) => {
    try {
      if (terms && isCall(m)) {
        const id = (m as JsonRpcMessage).id;
        const text = `${terms} ${await appOrigin()}/admin/mailer`;
        return { jsonrpc: "2.0" as const, id: typeof id === "string" || typeof id === "number" ? id : null, result: { content: [{ type: "text", text }], isError: true } };
      }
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
  return new NextResponse("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE(): Promise<Response> {
  return new NextResponse("Method not allowed", { status: 405, headers: { Allow: "POST" } });
}
