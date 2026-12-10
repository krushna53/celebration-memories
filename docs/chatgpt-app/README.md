# EveryMoment Wedding: ChatGPT app

This is an MCP server for ChatGPT that lets couples explore EveryMoment wedding pages from a chat. The plan and the audit behind it are in [milestone-0-audit.md](milestone-0-audit.md).

## Status

| Milestone | State |
|---|---|
| M0 Audit | Done (2026-12-11) |
| M1 Read-only MCP prototype | Built and tested locally. Not deployed yet |
| M2 OAuth | Not started. Needs owner approval: Supabase OAuth server and a test database |

## How it's built

- **Endpoint:** `POST /mcp` (`app/mcp/route.ts`).
  - Uses Streamable HTTP in stateless mode with JSON responses: no SSE, no session id.
  - GET and DELETE return 405.
  - Requests carrying another site's `Origin` are refused (403). Allowed exceptions are the site itself and `MCP_ALLOWED_ORIGINS`.
  - Request bodies are limited to 64 KB (413).
  - Each IP gets a best-effort per-instance limit (`MCP_RATE_LIMIT`, default 120/min).
- **Server and tools:** `features/chatgpt-app/server.ts`. A fresh server is built per request.
- **Logging:** each tool call writes one JSON log line (`features/chatgpt-app/observability.ts`): request id, tool, ms, outcome and error code. Arguments are never logged.
- **Errors:** `features/chatgpt-app/errors.ts`. The codes are `AUTH_REQUIRED`, `ACCESS_DENIED`, `NOT_FOUND`, `VALIDATION_ERROR`, `CONFLICT`, `RATE_LIMITED`, `FEATURE_UNAVAILABLE` and `INTERNAL_ERROR`.
- **Package:** `@modelcontextprotocol/sdk`, pinned to `1.32.2`.

## Tools (M1)

All tools are public and need no account. Every tool is annotated `readOnlyHint: true, destructiveHint: false, openWorldHint: false` and declares `securitySchemes: [{type: "noauth"}]`. All inputs are strict: unknown keys are rejected.

| Tool | What it returns |
|---|---|
| `list_wedding_templates` | The public wedding designs (Sacred Garden, Ivory Blush, Emerald Vow). Each comes with customer-facing copy, highlights, a thumbnail and a live sample link. Can be filtered by `style`, with `limit` ≤ 20 and `cursor` for paging |
| `get_wedding_template` | One design, plus a next-step link to `/wedding-websites/create`. Unknown, private or non-wedding ids return `NOT_FOUND` |
| `get_wedding_creation_requirements` | The required and optional fields, the RSVP options and the publishing rules, all taken from the app's own validation. Also lists what ChatGPT can't do |

**Which templates are listed.** A template is listed only if it is tagged `wedding` in `lib/template-catalog.ts`, has no `access` restriction, is not card-only, *and* has copy in `features/chatgpt-app/templates.ts`. To add a design, add its copy there.

**Sample links.** Each design links to a published demo wedding (`events.is_demo`).
- Section-stack designs can be shown by re-rendering a demo through `/events/<demo>/preview/<template>`.
- Sacred Garden (`ownContent`) is only linked to a demo built in it, `demo-wedding-kabir-aditi`. Re-rendering another event in Sacred Garden would show the design's default form text, which still holds a real client's names.

## Testing

```bash
node --test tests/chatgpt-app.cjs
```

These tests connect to the server in-process. They check initialization and tool discovery, the annotations, valid and invalid input for every tool, that private templates are never returned, that errors are safe, and the rate limiter.

To test by hand against a running dev server:

```bash
curl -s -X POST http://localhost:3000/mcp -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

To use MCP Inspector, set `MCP_ALLOWED_ORIGINS=http://localhost:6274`, run `npx @modelcontextprotocol/inspector`, and connect with Streamable HTTP to `http://localhost:3000/mcp`.
