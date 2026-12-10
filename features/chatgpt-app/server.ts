import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { toolError, toolResult } from "@/features/chatgpt-app/errors";
import { withToolLogging } from "@/features/chatgpt-app/observability";
import { weddingCreationRequirements } from "@/features/chatgpt-app/requirements";
import { findPublicWeddingTemplate, listPublicWeddingTemplates, type DemoWedding } from "@/features/chatgpt-app/templates";

/**
 * The EveryMoment Wedding MCP server (ChatGPT app). Built fresh for every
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
}

const INSTRUCTIONS = `EveryMoment Wedding helps couples plan a wedding webpage on EveryMoment (everymoment.in).
Right now this app can show the public wedding designs and explain what details a wedding page needs.
Creating, editing, previewing and publishing a page are not available in ChatGPT yet: send the user to the websiteUrl returned by get_wedding_creation_requirements.
Never say a page was created or published unless a tool result confirms it.`;

const READ_ONLY_PUBLIC = { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true } as const;
const NO_AUTH = { securitySchemes: [{ type: "noauth" }] };

const PAGE_SIZE_MAX = 20;
const STYLES = ["romantic", "formal"] as const;

const templateShape = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  style: z.string(),
  highlights: z.array(z.string()),
  previewImageUrl: z.string(),
  previewUrl: z.string().nullable(),
  available: z.boolean(),
});

const templateIdSchema = z.string().min(1).max(64).regex(/^[a-z0-9-]+$/, "Use a template id from list_wedding_templates.");

export function createWeddingMcpServer(deps: WeddingMcpDeps): McpServer {
  const server = new McpServer({ name: "everymoment-wedding", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "list_wedding_templates",
    {
      title: "List wedding designs",
      description:
        "Lists EveryMoment's public wedding webpage designs with a short description, highlights, a preview image and a live sample page. No account needed.",
      inputSchema: z
        .object({
          style: z.enum(STYLES).optional().describe("Only designs in this style."),
          limit: z.number().int().min(1).max(PAGE_SIZE_MAX).optional().describe(`Page size, 1–${PAGE_SIZE_MAX} (default 10).`),
          cursor: z.string().regex(/^\d{1,3}$/).optional().describe("nextCursor from a previous call."),
        })
        .strict(),
      outputSchema: z.object({ templates: z.array(templateShape), nextCursor: z.string().nullable() }),
      annotations: READ_ONLY_PUBLIC,
      _meta: NO_AUTH,
    },
    withToolLogging("list_wedding_templates", deps.requestId, async ({ style, limit = 10, cursor }) => {
      const all = listPublicWeddingTemplates(deps.siteUrl, await deps.demoWeddings()).filter((t) => !style || t.style === style);
      const start = cursor ? Number(cursor) : 0;
      const templates = all.slice(start, start + limit);
      const nextCursor = start + limit < all.length ? String(start + limit) : null;
      const summary = templates.length
        ? `${templates.length} wedding design${templates.length === 1 ? "" : "s"}: ${templates.map((t) => t.name).join(", ")}.`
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
      annotations: READ_ONLY_PUBLIC,
      _meta: NO_AUTH,
    },
    withToolLogging("get_wedding_template", deps.requestId, async ({ templateId }) => {
      const template = findPublicWeddingTemplate(templateId, deps.siteUrl, await deps.demoWeddings());
      if (!template) return toolError("NOT_FOUND", "That wedding design isn't available. Call list_wedding_templates to see the current designs.");
      const nextStep = {
        text: "To save a wedding page in this design, create it on the EveryMoment website (an account is needed to save and publish).",
        url: `${deps.siteUrl}/wedding-websites/create`,
      };
      return toolResult({ template, nextStep }, `${template.name}: ${template.description}`);
    }),
  );

  server.registerTool(
    "get_wedding_creation_requirements",
    {
      title: "What a wedding page needs",
      description:
        "Explains which details are required and optional for an EveryMoment wedding page, the supported RSVP options, how publishing works, and what can't be done from ChatGPT. No account needed.",
      inputSchema: z.object({}).strict(),
      annotations: READ_ONLY_PUBLIC,
      _meta: NO_AUTH,
    },
    withToolLogging("get_wedding_creation_requirements", deps.requestId, async () => {
      const requirements = weddingCreationRequirements(deps.siteUrl);
      return toolResult(requirements, "Required: groom's name, bride's name, and the wedding date and start time. Everything else is optional.");
    }),
  );

  return server;
}
