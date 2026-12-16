import "server-only";

import { revokeFamily, type AccessGrant } from "@/services/oauth-server";
import { getSocialConnection, getSocialCredentials, type SocialProvider } from "@/services/social-connections";
import { instagramCredentials, postPageToInstagramAs } from "@/services/instagram-account";
import { checkShareUrl, isScreenshotUrl, postPageToLinkedIn, readPagePreview, takeScreenshot } from "@/services/social-share";

/**
 * The "EveryMoment" connector for Claude (app/api/mcp/everymoment/route.ts).
 * Every request carries the person's login pass (OAuth access token, see
 * services/oauth-server.ts): they signed in on EveryMoment and connected
 * LinkedIn once, and Claude keeps and renews the pass. Posts go to THAT
 * person's LinkedIn (their token in Firebase), never the site owner's.
 */

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "everymoment", title: "EveryMoment", version: "1.0.0" };

export interface McpContext {
  /** Who this request is from (checked from the Bearer token by the route). */
  user: AccessGrant;
  /** Where links should point (the site the connector runs on). */
  siteUrl: string;
}

const INSTRUCTIONS = [
  "EveryMoment connector. The user is already signed in to EveryMoment (they did it once in the browser); everymoment_status shows who.",
  "NEVER ask the user for their EveryMoment or LinkedIn password or email in the chat. To switch accounts, call everymoment_logout; Claude then asks them to sign in again in the browser.",
  "To share a page: preview_page first, show the screenshot link and your proposed caption, and call share_page only after the user confirms.",
  "Posts go to the logged-in user's own LinkedIn and Instagram accounts (whichever they connected).",
].join(" ");

const TOOLS = [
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
    description: "Logs this Claude out of EveryMoment (to switch accounts). The next request will ask the user to sign in again in the browser.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "preview_page",
    title: "Preview an EveryMoment page",
    description:
      "Reads an EveryMoment page's title and description and takes a screenshot of its first screen. Show the user the screenshot link and a proposed caption, then pass the screenshot URL to share_page.",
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
    title: "Post a page to my LinkedIn and Instagram",
    description:
      "Posts an EveryMoment page to the logged-in user's OWN LinkedIn and/or Instagram: a screenshot of the page's first screen plus the caption and the link (on LinkedIn a link card is also possible). By default it posts to every account they've connected (see everymoment_status); pass platforms to choose. This posts publicly and immediately: always preview_page first, show the screenshot, the exact caption and which platforms, and only call this after the user confirms. Write captions that sound like a person, not an ad: 2–4 short lines, one call to visit, 3–5 hashtags. Don't put the link in the caption; it's added automatically.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full https link to a page on the EveryMoment site." },
        caption: { type: "string", description: "Post text. Max 2800 characters." },
        platforms: {
          type: "array",
          items: { type: "string", enum: ["linkedin", "instagram"] },
          description: "Where to post. Default: every connected account.",
        },
        style: { type: "string", enum: ["screenshot", "link"], description: "screenshot (default) or link (LinkedIn link card; Instagram always uses the screenshot)." },
        screenshot_url: { type: "string", description: "The screenshot URL from preview_page, so the post shows what the user approved." },
      },
      required: ["url", "caption"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
] as const;

const text = (t: string, isError = false) => ({ content: [{ type: "text", text: t }], isError });

async function callTool(name: string, args: Record<string, unknown>, ctx: McpContext) {
  const user = ctx.user;
  const connectLink = `${ctx.siteUrl}/admin/linkedin`;

  if (name === "everymoment_status") {
    const lines = [`Signed in to EveryMoment as ${user.displayName ?? "your account"}.`];
    for (const [provider, label] of [["linkedin", "LinkedIn"], ["instagram", "Instagram"]] as const) {
      const c = await getSocialConnection(user.userId, provider);
      lines.push(
        !c
          ? `${label}: not connected. Connect it here (you'll approve on ${label}, then come back): ${connectLink}`
          : c.expired
            ? `${label}: connection expired. Reconnect here: ${connectLink}`
            : `${label}: connected as ${c.displayName ?? "your account"}; posts go to your own account.`,
      );
    }
    return text(lines.join("\n"));
  }

  if (name === "everymoment_logout") {
    await revokeFamily(user.familyId);
    return text("Logged out of EveryMoment. Next time, Claude will ask you to sign in again in the browser.");
  }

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
    const { url, caption, style, screenshot_url, platforms } = args;
    if (typeof url !== "string" || typeof caption !== "string") return text("url and caption are required.", true);
    if (!caption.trim()) return text("caption can't be empty.", true);
    if (caption.length > 2200) return text("caption is longer than 2200 characters (Instagram's limit).", true);
    if (style !== undefined && style !== "screenshot" && style !== "link") return text('style must be "screenshot" or "link".', true);
    if (platforms !== undefined && (!Array.isArray(platforms) || !platforms.every((p) => p === "linkedin" || p === "instagram") || !platforms.length)) {
      return text('platforms must be a list with "linkedin" and/or "instagram".', true);
    }
    const checked = checkShareUrl(url);
    if (!checked.ok) return text(checked.error, true);

    // Which accounts: the ones asked for, or every connected one.
    let targets: SocialProvider[] = (platforms as SocialProvider[] | undefined) ?? [];
    if (!targets.length) {
      for (const p of ["linkedin", "instagram"] as const) {
        const c = await getSocialConnection(user.userId, p);
        if (c && !c.expired) targets.push(p);
      }
      if (!targets.length) return text(`No LinkedIn or Instagram connected yet. Connect them here: ${connectLink}`, true);
    }
    targets = [...new Set(targets)];

    let preview = null;
    try {
      preview = await readPagePreview(checked.url);
    } catch {
      // Only used for the link card title / image alt text.
    }

    // Instagram always needs an image; LinkedIn needs one unless it's a link card.
    const needShot = targets.includes("instagram") || (style ?? "screenshot") === "screenshot";
    let screenshotUrl: string | null = null;
    if (needShot) {
      if (typeof screenshot_url === "string" && isScreenshotUrl(screenshot_url)) {
        screenshotUrl = screenshot_url;
      } else {
        try {
          screenshotUrl = (await takeScreenshot(checked.url)).url;
        } catch (err) {
          return text(`${err instanceof Error ? err.message : String(err)} Nothing was posted.`, true);
        }
      }
    }

    const lines: string[] = [];
    let anyOk = false;
    for (const platform of targets) {
      try {
        if (platform === "linkedin") {
          const creds = await getSocialCredentials(user.userId, "linkedin");
          if ("error" in creds) throw new Error(`${creds.error} Connect it here: ${connectLink}`);
          const posted = await postPageToLinkedIn({
            token: creds.token,
            author: `urn:li:person:${creds.memberId}`,
            url: checked.url,
            caption,
            preview,
            screenshotUrl: (style ?? "screenshot") === "screenshot" ? screenshotUrl : null,
          });
          lines.push(`LinkedIn: posted${posted.url ? ` — ${posted.url}` : ""}`);
        } else {
          const creds = await instagramCredentials(user.userId);
          if ("error" in creds) throw new Error(`${creds.error} Connect it here: ${connectLink}`);
          const posted = await postPageToInstagramAs({ token: creds.token, igUserId: creds.igUserId, url: checked.url, caption, imageUrl: screenshotUrl! });
          lines.push(`Instagram: posted${posted.url ? ` — ${posted.url}` : ""}`);
        }
        anyOk = true;
        console.log(`[everymoment-mcp] user ${user.userId} posted ${checked.url} to ${platform}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const label = platform === "linkedin" ? "LinkedIn" : "Instagram";
        lines.push(
          /HTTP 401|HTTP 190|expired|Session has expired|access token/i.test(message) && !message.includes(connectLink)
            ? `${label}: FAILED — ${label} didn't accept your connection. Reconnect it here: ${connectLink}`
            : `${label}: FAILED — ${message}`,
        );
      }
    }
    return text(lines.join("\n"), !anyOk);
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
