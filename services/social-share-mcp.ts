import "server-only";

import { PLATFORMS, configuredPlatforms, describeLinkedIn, readPagePreview, sharePage, takeScreenshot, type Platform } from "@/services/social-share";

/**
 * A minimal, stateless MCP server (Streamable HTTP, JSON responses only)
 * exposing EveryMoment's social sharing as tools Claude can call.
 * Transport + auth live in app/api/mcp/[secret]/route.ts.
 */

const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "everymoment-social", title: "EveryMoment Social Share", version: "1.0.0" };

type JsonRpcId = string | number | null;
interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: "list_social_accounts",
    title: "List connected social accounts",
    description: "Shows which of EveryMoment's social accounts (Facebook Page, Instagram, LinkedIn profile) are set up for posting.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "preview_page",
    title: "Preview an EveryMoment page",
    description:
      "Reads an EveryMoment page's title, description and preview image, and takes a screenshot of its first screen (the image a screenshot post will show). Call this before share_page, show the user the screenshot link and your proposed caption, and pass the returned screenshot URL to share_page as screenshot_url.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full https link to a page on the EveryMoment site." },
        screenshot: { type: "boolean", description: "Take a screenshot of the first screen too. Default true." },
      },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "share_page",
    title: "Post a page to social media",
    description:
      "Publishes an EveryMoment page to social media. By default (style \"screenshot\") the post is a screenshot of the page's first screen with the caption and the page link. This posts publicly and immediately: always run preview_page first, show the user the screenshot link, the exact caption and the platforms, and only call this after they confirm. Write captions that sound like a person, not an ad: 2-4 short lines about what the page is and who it's for, one clear call to visit the link, and 3-5 relevant hashtags. Don't put the link in the caption; it's added on its own line. Instagram gets the page's preview photo (or image_url), since it wants square-ish photos.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full https link to a page on the EveryMoment site." },
        caption: { type: "string", description: "Post text, written for the user's audience. Max 2200 characters." },
        platforms: {
          type: "array",
          items: { type: "string", enum: [...PLATFORMS] },
          minItems: 1,
          description: "Where to post.",
        },
        style: {
          type: "string",
          enum: ["screenshot", "link"],
          description: "screenshot (default): screenshot of the page's first screen plus the link. link: a link preview card only.",
        },
        screenshot_url: { type: "string", description: "The screenshot URL returned by preview_page, so the post shows exactly what the user approved." },
        image_url: { type: "string", description: "Instagram only: a public https photo. Defaults to the page's preview image." },
      },
      required: ["url", "caption", "platforms"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
] as const;

function result(id: JsonRpcId, value: unknown) {
  return { jsonrpc: "2.0" as const, id, result: value };
}
function error(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: "2.0" as const, id, error: { code, message } };
}
function toolText(text: string, isError = false) {
  return { content: [{ type: "text", text }], isError };
}

async function callTool(name: string, args: Record<string, unknown>) {
  if (name === "list_social_accounts") {
    const configured = configuredPlatforms();
    const lines = [
      `facebook: ${configured.facebook ? "ready" : "not set up"}`,
      `instagram: ${configured.instagram ? "ready" : "not set up"}`,
      `linkedin: ${await describeLinkedIn()}`,
    ];
    return toolText(lines.join("\n"));
  }

  if (name === "preview_page") {
    if (typeof args.url !== "string") return toolText("url is required.", true);
    try {
      const p = await readPagePreview(args.url);
      const lines = [`Link: ${p.url}`, `Title: ${p.title ?? "(none)"}`, `Description: ${p.description ?? "(none)"}`, `Preview image: ${p.image ?? "(none — Instagram will need image_url)"}`];
      if (args.screenshot !== false) {
        try {
          const shot = await takeScreenshot(p.url);
          const size = shot.width && shot.height ? ` (${shot.width}×${shot.height})` : "";
          lines.push(`Screenshot of the first screen${size}: ${shot.url}`);
        } catch (err) {
          lines.push(`Screenshot: failed — ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return toolText(lines.join("\n"));
    } catch (err) {
      return toolText(err instanceof Error ? err.message : String(err), true);
    }
  }

  if (name === "share_page") {
    const { url, caption, platforms, image_url, screenshot_url, style } = args;
    if (typeof url !== "string" || typeof caption !== "string" || !Array.isArray(platforms) || platforms.length === 0) {
      return toolText("url, caption and at least one platform are required.", true);
    }
    if (!caption.trim()) return toolText("caption can't be empty.", true);
    if (caption.length > 2200) return toolText("caption is longer than 2200 characters.", true);
    const bad = platforms.filter((p) => !PLATFORMS.includes(p as Platform));
    if (bad.length) return toolText(`Unknown platform(s): ${bad.join(", ")}. Use ${PLATFORMS.join(", ")}.`, true);
    if (image_url !== undefined && typeof image_url !== "string") return toolText("image_url must be a string.", true);
    if (screenshot_url !== undefined && typeof screenshot_url !== "string") return toolText("screenshot_url must be a string.", true);
    if (style !== undefined && style !== "screenshot" && style !== "link") return toolText('style must be "screenshot" or "link".', true);

    const results = await sharePage({
      url,
      caption,
      platforms: platforms as Platform[],
      style: style ?? "screenshot",
      screenshotUrl: (screenshot_url as string | undefined) ?? null,
      imageUrl: (image_url as string | undefined) ?? null,
    });
    const lines = results.map((r) => (r.ok ? `${r.platform}: posted${r.url ? ` — ${r.url}` : ` (id ${r.postId})`}` : `${r.platform}: FAILED — ${r.error}`));
    return toolText(lines.join("\n"), results.every((r) => !r.ok));
  }

  return null;
}

/** Handles one JSON-RPC message. Returns null for notifications (no reply). */
export async function handleMcpMessage(msg: unknown) {
  const req = msg as Partial<JsonRpcRequest> | null;
  if (!req || typeof req !== "object" || req.jsonrpc !== "2.0" || typeof req.method !== "string") {
    return error(null, -32600, "Invalid Request");
  }
  const isNotification = req.id === undefined;
  const id = req.id ?? null;

  switch (req.method) {
    case "initialize": {
      const asked = typeof req.params?.protocolVersion === "string" ? req.params.protocolVersion : "";
      return result(id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions:
          "Shares EveryMoment pages on EveryMoment's social accounts as a screenshot of the page plus the link. Always preview_page first, show the user the screenshot and caption, and call share_page only after they confirm.",
      });
    }
    case "ping":
      return isNotification ? null : result(id, {});
    case "tools/list":
      return result(id, { tools: TOOLS });
    case "tools/call": {
      const name = req.params?.name;
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
      if (typeof name !== "string") return error(id, -32602, "Missing tool name");
      const out = await callTool(name, args);
      return out ? result(id, out) : error(id, -32602, `Unknown tool: ${name}`);
    }
    default:
      if (isNotification) return null; // notifications/initialized, cancelled, etc.
      return error(id, -32601, `Method not found: ${req.method}`);
  }
}
