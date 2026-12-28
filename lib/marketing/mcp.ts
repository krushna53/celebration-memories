import { z } from "zod/v4";

import { MCP_PROTOCOL_VERSIONS, type JsonRpcMessage, type JsonRpcReply } from "@/lib/mailer/mcp";

/**
 * The marketing manager's Claude connector (app/api/marketing-mcp): what the weekly cloud task may do.
 * Read the brief, draft posts, note what Buffer did, save reports. There is deliberately no approve,
 * budget or settings tool: those need the owner at /admin/marketing. The database enforces the same
 * rules again (supabase/migrations/20261228130000_marketing_manager.sql).
 */

/** A problem Claude can fix (bad input, not approved yet), not a server fault. */
export class MarketingToolError extends Error {}

export interface MarketingToolDeps {
  /** Calls one public.marketing_* database function. */
  rpc: (name: string, args?: Record<string, unknown>) => Promise<unknown>;
  /** Whether `quote` is really in the text of that live EveryMoment page. */
  quoteIsLive: (url: string, quote: string) => Promise<boolean>;
  /** A temporary download link for a template reel (/admin/template-reels), or null. */
  reelVideo: (reelId: string) => Promise<string | null>;
}

/** Media we made ourselves and never put in Buffer yet. */
const TEMPLATE_REEL = "template-reel:";

const id = z.string().uuid();
const pageUrl = z.string().url().regex(/^https:\/\/everymoment\.in(\/|\?|$)/, "must be an https://everymoment.in page");
const quote = z.string().trim().min(8).max(300).describe("Words copied exactly from that live page. The server checks them.");
const media = z
  .array(z.object({ type: z.enum(["image", "video", "document"]), asset_id: z.string().min(1).max(200), url: z.string().url().startsWith("https://").optional(), alt: z.string().max(500).optional() }).strict())
  .max(10);
const metrics = z.record(z.string().regex(/^[A-Za-z]{2,40}$/), z.number().finite());

const postInput = z
  .object({
    discovery_id: id.optional().describe("From get_weekly_brief → to_promote, when the post is about one."),
    channel: z.enum(["instagram", "linkedin"]),
    format: z.enum(["reel", "carousel", "image", "text", "document", "video"]),
    title: z.string().trim().min(3).max(200),
    angle: z.string().trim().min(3).max(200).describe("The one idea of this post. Must differ from earlier posts about the same thing."),
    language: z.enum(["English", "Hindi", "Marathi", "Hinglish"]).default("English"),
    hook: z.string().trim().max(300).default(""),
    script: z.array(z.string().max(1000)).max(20).default([]),
    storyboard: z.array(z.string().max(1000)).max(20).default([]),
    caption: z.string().trim().min(20).max(3000),
    hashtags: z.array(z.string().regex(/^#[\p{L}\p{M}\p{N}_]+$/u)).max(30).default([]),
    media: media.default([]).describe("Final files already uploaded to Buffer (uploading does not publish)."),
    destination_url: pageUrl.describe("With utm_source, utm_medium=social and utm_campaign."),
    claims: z.array(z.object({ claim: z.string().trim().min(3).max(300), url: pageUrl, quote }).strict()).min(1).max(12),
    scheduled_at: z.string().datetime({ offset: true }),
    cost_estimates: z
      .array(z.object({ provider: z.string().min(2).max(60), item: z.string().min(2).max(120), quantity: z.number().positive(), unit: z.string().min(1).max(30), unit_cost_usd: z.number().nonnegative(), price_source: z.string().url().startsWith("https://") }).strict())
      .max(20)
      .default([])
      .describe("Every paid step at the provider's published price. Leave empty when nothing is paid."),
  })
  .strict();

interface Tool {
  description: string;
  input: z.ZodType;
  readOnly?: boolean;
  run: (args: never, deps: MarketingToolDeps) => Promise<unknown>;
}

const tool = <S extends z.ZodType>(description: string, input: S, run: (args: z.output<S>, deps: MarketingToolDeps) => Promise<unknown>, readOnly = false): Tool => ({
  description,
  input,
  run: run as Tool["run"],
  readOnly,
});
const none = z.object({}).strict();

async function requireLive(items: { url: string; quote: string }[], deps: MarketingToolDeps) {
  const live = await Promise.all(items.map((item) => deps.quoteIsLive(item.url, item.quote)));
  const missing = items.filter((_, index) => !live[index]);
  if (missing.length) throw new MarketingToolError(`Not found on the live page: ${missing.map((item) => `"${item.quote}" (${item.url})`).join("; ")}. Drop or correct those claims.`);
}

export const MARKETING_TOOLS: Record<string, Tool> = {
  get_weekly_brief: tool(
    "Everything needed to plan the week: settings, budget left, the latest website scan, what to promote, and recent posts with results and rejection notes.",
    none,
    (_, deps) => deps.rpc("marketing_agent_brief"),
    true,
  ),
  record_feature: tool(
    "Record a product feature found in the code or changelog. It counts as live only when live_quote is on the live page.",
    z.object({ key: z.string().regex(/^[a-z0-9-]{3,80}$/), name: z.string().min(3).max(200), description: z.string().max(1000).default(""), page_url: pageUrl, live_quote: quote, commit: z.string().max(80).optional(), priority: z.number().int().min(0).max(100).default(60) }).strict(),
    async ({ live_quote, commit, ...item }, deps) => {
      await requireLive([{ url: item.page_url, quote: live_quote }], deps);
      return deps.rpc("marketing_record_feature", { item: { ...item, evidence: { live_quote, commit } } });
    },
  ),
  submit_post: tool(
    "Submit one draft for the owner's approval. Publishes nothing. Never mention Krushna Web Works or other businesses, and never invent numbers, testimonials or features.",
    postInput,
    async (item, deps) => {
      await requireLive(item.claims, deps);
      return deps.rpc("marketing_submit_post", { item });
    },
  ),
  attach_media: tool(
    "Add the final files to an idea. A paid idea must have the owner's production approval first.",
    z.object({ post_id: id, media: media.min(1) }).strict(),
    ({ post_id, media: files }, deps) => deps.rpc("marketing_attach_media", { target: post_id, files }),
  ),
  list_approved_posts: tool("Posts the owner approved that are not in Buffer yet.", none, (_, deps) => deps.rpc("marketing_approved_queue"), true),
  claim_post: tool(
    "Call right before creating the post in Buffer. Returns exactly what was approved: use it unchanged. Fails if it isn't approved.",
    z.object({ post_id: id }).strict(),
    async ({ post_id }, deps) => {
      const post = (await deps.rpc("marketing_claim_post", { target: post_id })) as { media?: { type: string; asset_id: string }[] };
      const files = await Promise.all((post.media ?? []).map(async (file) => {
        if (!file.asset_id.startsWith(TEMPLATE_REEL)) return file;
        const url = await deps.reelVideo(file.asset_id.slice(TEMPLATE_REEL.length));
        if (!url) {
          // Give the claim back, so the post isn't stuck.
          await deps.rpc("marketing_record_failure", { target: post_id, message: "The template reel's video could not be found." });
          throw new MarketingToolError("The template reel's video could not be found. Leave this post for the owner.");
        }
        return { type: file.type, url, upload_to_buffer_first: true };
      }));
      return { ...post, media: files };
    },
  ),
  record_scheduled: tool(
    "Record the Buffer post id after Buffer accepted a claimed post.",
    z.object({ post_id: id, buffer_post_id: z.string().min(3).max(100), buffer_channel_id: z.string().min(3).max(100) }).strict(),
    (a, deps) => deps.rpc("marketing_record_scheduled", { target: a.post_id, buffer_id: a.buffer_post_id, buffer_channel: a.buffer_channel_id }),
  ),
  record_failure: tool(
    "Record that Buffer refused a claimed post or failed to publish it. Three failed attempts stop it for the owner.",
    z.object({ post_id: id, message: z.string().min(3).max(500) }).strict(),
    (a, deps) => deps.rpc("marketing_record_failure", { target: a.post_id, message: a.message }),
  ),
  record_results: tool(
    "Record that Buffer sent a post, with the metrics Buffer reports. Call again later to refresh them. Never estimate a number.",
    z.object({ buffer_post_id: z.string().min(3).max(100), external_url: z.string().url().startsWith("https://").optional(), metrics: metrics.default({}) }).strict(),
    (a, deps) => deps.rpc("marketing_record_published", { buffer_id: a.buffer_post_id, url: a.external_url ?? null, numbers: a.metrics }),
  ),
  save_report: tool(
    "Save this week's performance or SEO report for the owner.",
    z.object({ report_type: z.enum(["performance", "seo"]), summary: z.string().min(10).max(1000), sections: z.record(z.string().max(80), z.union([z.string().max(4000), z.array(z.string().max(1000)).max(40)])) }).strict(),
    (a, deps) => deps.rpc("marketing_save_report", { kind: a.report_type, headline: a.summary, body: a.sections }),
  ),
};

const INSTRUCTIONS =
  "EveryMoment's marketing manager. Start with get_weekly_brief. Drafts wait for the owner at https://everymoment.in/admin/marketing; you cannot approve them. " +
  "To schedule: list_approved_posts, then for each one claim_post → create it in Buffer exactly as returned → record_scheduled (or record_failure). " +
  "Media marked upload_to_buffer_first is our own reel: upload that url with Buffer's upload_asset and use the asset id it returns. " +
  "If maybe_already_created is true, look for it in Buffer first and record it instead of creating it again.";

const text = (value: unknown, isError = false) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value ?? { ok: true }) }], isError });

export async function handleMarketingMessage(message: JsonRpcMessage, deps: MarketingToolDeps): Promise<JsonRpcReply | null> {
  const replyId = typeof message?.id === "string" || typeof message?.id === "number" ? message.id : null;
  const ok = (result: unknown): JsonRpcReply => ({ jsonrpc: "2.0", id: replyId, result });
  const failed = (code: number, reason: string): JsonRpcReply => ({ jsonrpc: "2.0", id: replyId, error: { code, message: reason } });
  if (message?.jsonrpc !== "2.0" || typeof message.method !== "string") return failed(-32600, "Invalid request");
  if (message.id === undefined) return null;
  const params = (message.params ?? {}) as { name?: unknown; arguments?: unknown; protocolVersion?: unknown };

  switch (message.method) {
    case "initialize": {
      const asked = MCP_PROTOCOL_VERSIONS.find((version) => version === params.protocolVersion);
      return ok({ protocolVersion: asked ?? MCP_PROTOCOL_VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: "everymoment-marketing", version: "1.0.0" }, instructions: INSTRUCTIONS });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({
        tools: Object.entries(MARKETING_TOOLS).map(([name, { description, input, readOnly }]) => ({
          name, description, inputSchema: z.toJSONSchema(input, { io: "input" }), annotations: { readOnlyHint: Boolean(readOnly), destructiveHint: false, openWorldHint: false },
        })),
      });
    case "tools/call": {
      const name = String(params.name);
      const found = Object.hasOwn(MARKETING_TOOLS, name) ? MARKETING_TOOLS[name] : undefined;
      if (!found) return failed(-32602, `Unknown tool: ${name}`);
      const parsed = found.input.safeParse(params.arguments ?? {});
      if (!parsed.success) return ok(text(parsed.error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; "), true));
      try {
        return ok(text(await found.run(parsed.data as never, deps)));
      } catch (error) {
        if (error instanceof MarketingToolError) return ok(text(error.message, true));
        throw error;
      }
    }
    default:
      return failed(-32601, `Method not found: ${message.method}`);
  }
}
