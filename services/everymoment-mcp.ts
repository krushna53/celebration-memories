import "server-only";

import { getSessionUser, logoutSession, startLogin } from "@/services/claude-sessions";
import { getSocialConnection, getSocialCredentials } from "@/services/social-connections";
import { checkShareUrl, isScreenshotUrl, postPageToLinkedIn, readPagePreview, takeScreenshot } from "@/services/social-share";

/**
 * The "EveryMoment" connector for Claude (app/api/mcp/everymoment/route.ts).
 * Anyone can add it; it does nothing until the person types
 * "everymoment login" and approves on EveryMoment's own website. After
 * that, posts go to THAT person's LinkedIn (their token from
 * social_connections), never the site owner's.
 */

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "everymoment", title: "EveryMoment", version: "1.0.0" };

export interface McpContext {
  /** The Mcp-Session-Id Claude sent; identifies this Claude session. */
  sessionId: string | null;
  /** Where login/connect links should point (the site the connector runs on). */
  siteUrl: string;
}

const INSTRUCTIONS = [
  "EveryMoment connector. When the user says 'everymoment login' (or asks to log in to EveryMoment), call everymoment_login and show them the link and code.",
  "NEVER ask the user for their EveryMoment or LinkedIn password or email in the chat: they sign in on the EveryMoment page the link opens.",
  "To share a page: preview_page first, show the screenshot link and your proposed caption, and call share_page only after the user confirms.",
  "Posts go to the logged-in user's own LinkedIn profile.",
].join(" ");

const TOOLS = [
  {
    name: "everymoment_login",
    title: "Log in to EveryMoment",
    description:
      "Starts 'everymoment login'. Returns a link and a short code: the user opens the link, signs in on EveryMoment's own login page (email + password or Google) and approves the code. Never ask for their password in chat. After they say they're done, call everymoment_status to confirm.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: "everymoment_status",
    title: "Who's logged in",
    description: "Shows which EveryMoment account this Claude session is logged in as, and whether their LinkedIn is connected (with a link to connect it if not).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "everymoment_logout",
    title: "Log out of EveryMoment",
    description: "Logs this Claude session out of EveryMoment.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "preview_page",
    title: "Preview an EveryMoment page",
    description:
      "Reads an EveryMoment page's title and description and takes a screenshot of its first screen. Requires being logged in. Show the user the screenshot link and a proposed caption, then pass the screenshot URL to share_page.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", description: "Full https link to a page on the EveryMoment site." } },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "share_page",
    title: "Post a page to my LinkedIn",
    description:
      "Posts an EveryMoment page to the logged-in user's OWN LinkedIn profile: a screenshot of the page's first screen (default) or a link card, plus the caption and the link. This posts publicly and immediately: always preview_page first, show the screenshot and exact caption, and only call this after the user confirms. Write captions that sound like a person, not an ad: 2–4 short lines, one call to visit, 3–5 hashtags. Don't put the link in the caption; it's added automatically.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full https link to a page on the EveryMoment site." },
        caption: { type: "string", description: "Post text. Max 2800 characters." },
        style: { type: "string", enum: ["screenshot", "link"], description: "screenshot (default) or link (a link preview card)." },
        screenshot_url: { type: "string", description: "The screenshot URL from preview_page, so the post shows what the user approved." },
      },
      required: ["url", "caption"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
] as const;

const text = (t: string, isError = false) => ({ content: [{ type: "text", text: t }], isError });

function notLoggedIn() {
  return text("You're not logged in to EveryMoment in this Claude session. Say “everymoment login” to log in.", true);
}

async function callTool(name: string, args: Record<string, unknown>, ctx: McpContext) {
  if (name === "everymoment_login") {
    if (!ctx.sessionId) return text("This Claude session has no session id. Reconnect the EveryMoment connector (/mcp → Reconnect) and try again.", true);
    const current = await getSessionUser(ctx.sessionId);
    if (current) return text(`Already logged in as ${current.displayName ?? "your EveryMoment account"}. Say “everymoment logout” to switch accounts.`);
    const started = await startLogin(ctx.sessionId);
    if ("error" in started) return text(started.error, true);
    const link = `${ctx.siteUrl}/claude/connect?code=${started.code}`;
    return text(
      [
        `Open this link to log in: ${link}`,
        `Your code: ${started.code}`,
        "Sign in with your EveryMoment email and password (or Google) on that page, check the code matches, and click Approve Claude. The link works for 10 minutes.",
        "When you've approved, come back and say “done”.",
      ].join("\n"),
    );
  }

  const user = await getSessionUser(ctx.sessionId);

  if (name === "everymoment_status") {
    if (!user) return text("Not logged in. Say “everymoment login” to log in.");
    const li = await getSocialConnection(user.userId, "linkedin");
    const liLine = !li
      ? `LinkedIn: not connected. Connect it here (you'll approve on LinkedIn, then come back): ${ctx.siteUrl}/admin/linkedin`
      : li.expired
        ? `LinkedIn: connection expired. Reconnect here: ${ctx.siteUrl}/admin/linkedin`
        : `LinkedIn: connected as ${li.displayName ?? "your profile"}; posts go to your own profile.`;
    return text(`Logged in to EveryMoment as ${user.displayName ?? "your account"}.\n${liLine}`);
  }

  if (name === "everymoment_logout") {
    if (ctx.sessionId) await logoutSession(ctx.sessionId);
    return text("Logged out of EveryMoment in this Claude session.");
  }

  if (!user) return notLoggedIn();

  if (name === "preview_page") {
    if (typeof args.url !== "string") return text("url is required.", true);
    try {
      const p = await readPagePreview(args.url);
      const lines = [`Link: ${p.url}`, `Title: ${p.title ?? "(none)"}`, `Description: ${p.description ?? "(none)"}`];
      try {
        const shot = await takeScreenshot(p.url);
        lines.push(`Screenshot of the first screen: ${shot.url}`);
      } catch (err) {
        lines.push(`Screenshot: failed — ${err instanceof Error ? err.message : String(err)} (a link card can be posted instead)`);
      }
      return text(lines.join("\n"));
    } catch (err) {
      return text(err instanceof Error ? err.message : String(err), true);
    }
  }

  if (name === "share_page") {
    const { url, caption, style, screenshot_url } = args;
    if (typeof url !== "string" || typeof caption !== "string") return text("url and caption are required.", true);
    if (!caption.trim()) return text("caption can't be empty.", true);
    if (caption.length > 2800) return text("caption is longer than 2800 characters.", true);
    if (style !== undefined && style !== "screenshot" && style !== "link") return text('style must be "screenshot" or "link".', true);
    const checked = checkShareUrl(url);
    if (!checked.ok) return text(checked.error, true);

    const creds = await getSocialCredentials(user.userId, "linkedin");
    if ("error" in creds) return text(`${creds.error} Connect it here: ${ctx.siteUrl}/admin/linkedin`, true);

    let preview = null;
    try {
      preview = await readPagePreview(checked.url);
    } catch {
      // Only used for the link card title / image alt text.
    }

    let screenshotUrl: string | null = null;
    if ((style ?? "screenshot") === "screenshot") {
      if (typeof screenshot_url === "string" && isScreenshotUrl(screenshot_url)) {
        screenshotUrl = screenshot_url;
      } else {
        try {
          screenshotUrl = (await takeScreenshot(checked.url)).url;
        } catch (err) {
          return text(`${err instanceof Error ? err.message : String(err)} You can post a link card instead (style "link").`, true);
        }
      }
    }

    try {
      const posted = await postPageToLinkedIn({
        token: creds.token,
        author: `urn:li:person:${creds.memberId}`,
        url: checked.url,
        caption,
        preview,
        screenshotUrl,
      });
      console.log(`[everymoment-mcp] user ${user.userId} posted ${checked.url}: ${posted.postId}`);
      return text(`Posted to your LinkedIn${posted.url ? `: ${posted.url}` : "."}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/HTTP 401/.test(message)) return text(`LinkedIn didn't accept your connection. Reconnect it here: ${ctx.siteUrl}/admin/linkedin`, true);
      return text(message, true);
    }
  }

  return null;
}

/** Handles one JSON-RPC message. Returns null for notifications (no reply). */
export async function handleEveryMomentMessage(msg: unknown, ctx: McpContext) {
  const req = msg as { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> } | null;
  if (!req || typeof req !== "object" || req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return { jsonrpc: "2.0" as const, id: null, error: { code: -32600, message: "Invalid Request" } };
  }
  const isNotification = req.id === undefined;
  const id = req.id ?? null;
  const ok = (result: unknown) => ({ jsonrpc: "2.0" as const, id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0" as const, id, error: { code, message } });

  switch (req.method) {
    case "initialize": {
      const asked = typeof req.params?.protocolVersion === "string" ? req.params.protocolVersion : "";
      return ok({
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return isNotification ? null : ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      const name = req.params?.name;
      if (typeof name !== "string") return fail(-32602, "Missing tool name");
      const out = await callTool(name, (req.params?.arguments ?? {}) as Record<string, unknown>, ctx);
      return out ? ok(out) : fail(-32602, `Unknown tool: ${name}`);
    }
    default:
      return isNotification ? null : fail(-32601, `Method not found: ${req.method}`);
  }
}
