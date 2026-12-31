import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { authRequired, toolError, toolResult } from "@/features/chatgpt-app/errors";
import { withToolLogging } from "@/features/chatgpt-app/observability";
import { OAUTH_SCOPES } from "@/features/chatgpt-app/config";
import { weddingCreationRequirements } from "@/features/chatgpt-app/requirements";
import { findPublicWeddingTemplate, listPublicWeddingTemplates, type DemoWedding, type PublicWeddingTemplate } from "@/features/chatgpt-app/templates";

/**
 * The EveryMoment Wedding MCP server (ChatGPT app, and the wedding connector of the Claude plugin). Built fresh for every
 * HTTP request — the /mcp route is stateless — so nothing here may keep
 * per-user state. Tools are thin: they validate input, call trusted
 * helpers/services and shape a minimal result. See
 * docs/chatgpt-app/milestone-0-audit.md for the plan; this is Milestone 1
 * (public, read-only tools only).
 */

export interface WeddingMcpDeps {
  siteUrl: string;
  requestId: string;
  /** Published sample weddings used for template previews (may be empty). */
  demoWeddings: () => Promise<DemoWedding[]>;
  /** RFC 9728 metadata URL, quoted in the "connect your account" challenge. */
  resourceMetadataUrl: string;
  /** Counts of the signed-in account's events (services/chatgpt-app-auth.ts), or null to leave the account tool out (/mcp/weddings). */
  accountSummary: ((userId: string) => Promise<{ weddingCount: number; otherEventCount: number }>) | null;
}

/** The caller, as set by the /mcp route after it verified the Bearer token. */
interface CallerInfo {
  userId: string;
  email: string | null;
}

function callerFrom(extra: { authInfo?: { extra?: Record<string, unknown> } }): CallerInfo | null {
  const info = extra.authInfo?.extra;
  return info && typeof info.userId === "string" ? { userId: info.userId, email: typeof info.email === "string" ? info.email : null } : null;
}

const instructions = (account: boolean) => `EveryMoment Wedding helps couples plan a wedding webpage on EveryMoment (everymoment.in).
Right now this app can show the public wedding designs${account ? "," : ""} ${account ? "explain what details a wedding page needs, and (once the user connects their EveryMoment account) confirm which account is connected" : "and explain what details a wedding page needs. It needs no account"}.
Creating, editing, previewing and publishing a page are not available in this chat yet: send the user to the createUrl of the design they like, or the websiteUrl returned by get_wedding_creation_requirements.
Never say a page was created or published unless a tool result confirms it.`;

const READ_ONLY_PUBLIC = { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true } as const;
const NO_AUTH = { securitySchemes: [{ type: "noauth" }] };
const OAUTH = { securitySchemes: [{ type: "oauth2", scopes: OAUTH_SCOPES }] };

const PAGE_SIZE_MAX = 40;
const STYLES = ["romantic", "formal", "traditional", "modern"] as const;

const templateShape = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  style: z.string(),
  highlights: z.array(z.string()),
  previewImageUrl: z.string(),
  previewUrl: z.string().nullable(),
  createUrl: z.string(),
  available: z.boolean(),
});

const templateIdSchema = z.string().min(1).max(64).regex(/^[a-z0-9-]+$/, "Use a template id from list_wedding_templates.");

/** One design as text, with its links: some apps show the model only a result's text, not its structuredContent. */
const designLine = (t: PublicWeddingTemplate) =>
  `- ${t.name} (id: ${t.id}, ${t.style}): ${t.description}${t.previewUrl ? ` Sample: ${t.previewUrl}` : ""} Create: ${t.createUrl}`;

export function createWeddingMcpServer(deps: WeddingMcpDeps): McpServer {
  const server = new McpServer({ name: "everymoment-wedding", version: "0.1.0" }, { instructions: instructions(Boolean(deps.accountSummary)) });

  server.registerTool(
    "list_wedding_templates",
    {
      title: "List wedding designs",
      description:
        "Lists EveryMoment's public wedding webpage designs with a short description, highlights, a preview image and a live sample page. No account needed.",
      inputSchema: z
        .object({
          style: z.enum(STYLES).optional().describe("Only designs in this style."),
          limit: z.number().int().min(1).max(PAGE_SIZE_MAX).optional().describe(`Page size, 1–${PAGE_SIZE_MAX} (default ${PAGE_SIZE_MAX}).`),
          cursor: z.string().regex(/^\d{1,3}$/).optional().describe("nextCursor from a previous call."),
        })
        .strict(),
      outputSchema: z.object({ templates: z.array(templateShape), nextCursor: z.string().nullable() }),
      annotations: { title: "List wedding designs", ...READ_ONLY_PUBLIC },
      _meta: NO_AUTH,
    },
    withToolLogging("list_wedding_templates", deps.requestId, async ({ style, limit = PAGE_SIZE_MAX, cursor }) => {
      const all = listPublicWeddingTemplates(deps.siteUrl, await deps.demoWeddings()).filter((t) => !style || t.style === style);
      const start = cursor ? Number(cursor) : 0;
      const templates = all.slice(start, start + limit);
      const nextCursor = start + limit < all.length ? String(start + limit) : null;
      const summary = templates.length
        ? `${templates.length} of ${all.length} wedding design${all.length === 1 ? "" : "s"}:\n${templates.map(designLine).join("\n")}${nextCursor ? `\nMore: call again with cursor "${nextCursor}".` : ""}`
        : "No wedding designs match that.";
      return toolResult({ templates, nextCursor }, summary);
    }),
  );

  server.registerTool(
    "get_wedding_template",
    {
      title: "Get a wedding design",
      description: "Shows one public wedding design: what it looks like, what it includes and a live sample page. No account needed.",
      inputSchema: z.object({ templateId: templateIdSchema.describe("A template id from list_wedding_templates.") }).strict(),
      outputSchema: z.object({ template: templateShape, nextStep: z.object({ text: z.string(), url: z.string() }) }),
      annotations: { title: "Get a wedding design", ...READ_ONLY_PUBLIC },
      _meta: NO_AUTH,
    },
    withToolLogging("get_wedding_template", deps.requestId, async ({ templateId }) => {
      const template = findPublicWeddingTemplate(templateId, deps.siteUrl, await deps.demoWeddings());
      if (!template) return toolError("NOT_FOUND", "That wedding design isn't available. Call list_wedding_templates to see the current designs.");
      const nextStep = {
        text: "To save a wedding page in this design, create it on the EveryMoment website (an account is needed to save and publish).",
        url: template.createUrl,
      };
      return toolResult({ template, nextStep }, `${designLine(template)}\nIncludes: ${template.highlights.join(", ")}.\n${nextStep.text}`);
    }),
  );

  server.registerTool(
    "get_wedding_creation_requirements",
    {
      title: "What a wedding page needs",
      description:
        "Explains which details are required and optional for an EveryMoment wedding page, the supported RSVP options, how publishing works, and what can't be done from this chat. No account needed.",
      inputSchema: z.object({}).strict(),
      annotations: { title: "What a wedding page needs", ...READ_ONLY_PUBLIC },
      _meta: NO_AUTH,
    },
    withToolLogging("get_wedding_creation_requirements", deps.requestId, async () => {
      const requirements = weddingCreationRequirements(deps.siteUrl);
      return toolResult(requirements, [
        "Required: groom's name, bride's name, and the wedding date and start time. Everything else is optional.",
        `Optional: ${requirements.optional.map((f) => f.label).join(", ")}, and a list of functions.`,
        requirements.publishing.rule,
        `Only on the website: ${requirements.notAvailableInChat.join(", ")}.`,
        `Create the page: ${requirements.websiteUrl}`,
      ].join("\n"));
    }),
  );

  const { accountSummary } = deps;
  if (!accountSummary) return server;

  server.registerTool(
    "get_my_everymoment_account",
    {
      title: "Check my EveryMoment account",
      description:
        "Shows which EveryMoment account is connected and how many wedding pages it manages. Requires connecting an EveryMoment account.",
      inputSchema: z.object({}).strict(),
      outputSchema: z.object({ email: z.string().nullable(), weddingCount: z.number(), otherEventCount: z.number(), manageUrl: z.string() }),
      annotations: { title: "Check my EveryMoment account", ...READ_ONLY_PUBLIC },
      _meta: OAUTH,
    },
    withToolLogging("get_my_everymoment_account", deps.requestId, async (_args, extra) => {
      const caller = callerFrom(extra);
      if (!caller) return authRequired(deps.resourceMetadataUrl);
      const summary = await accountSummary(caller.userId);
      const data = { email: caller.email, ...summary, manageUrl: `${deps.siteUrl}/admin` };
      const weddings = summary.weddingCount === 1 ? "1 wedding page" : `${summary.weddingCount} wedding pages`;
      return toolResult(data, `Connected as ${caller.email ?? "your EveryMoment account"}, which manages ${weddings}.`);
    }),
  );

  return server;
}
