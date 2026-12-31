# EveryMoment Wedding: ChatGPT app

This is an MCP server for ChatGPT that lets couples explore EveryMoment wedding pages from a chat. The plan and the audit behind it are in [milestone-0-audit.md](milestone-0-audit.md).

## Status

| Milestone | State |
|---|---|
| M0 Audit | Done (2026-12-11) |
| M1 Read-only MCP prototype | Live (9f9a1d3, 2026-12-11) |
| M2 Account linking (OAuth) | Code built and tested locally; needs deploy + Supabase dashboard switches (below) |

## How it's built

- **Endpoint:** `POST /mcp` for ChatGPT and `POST /mcp/weddings` for Claude (both `features/chatgpt-app/handler.ts`).
  - `/mcp/weddings` has only the public tools and no sign-in: Claude's OAuth clients are trusted for the Event Mailer alone, so the account tool could never work there. Use this address for the Claude plugin and directory listing.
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
| `list_wedding_templates` | Every public wedding design: the website gallery (`features/weddings/preview-catalog.ts`), Ivory Blush and Emerald Vow. Each comes with customer-facing copy, highlights, a thumbnail, a live sample link and a link that opens the maker, in the text as well. Can be filtered by `style`, with `limit` ≤ 40 and `cursor` for paging |
| `get_wedding_template` | One design, plus a next-step link that opens the maker in it. Unknown, private or non-wedding ids return `NOT_FOUND` |
| `get_wedding_creation_requirements` | The required and optional fields, the RSVP options and the publishing rules, all taken from the app's own validation. Also lists what ChatGPT can't do |

**Which templates are listed.** A template is listed only if it is tagged `wedding` in `lib/template-catalog.ts`, has no `access` restriction, is not card-only, *and* has copy in `features/chatgpt-app/templates.ts`. To add a design, add its copy there. A design added to the website gallery is listed by itself; give it a `description` there, or a line in `GALLERY_COPY`.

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

## Account linking (M2)

ChatGPT links a user's EveryMoment account with OAuth 2.1. **Supabase Auth's OAuth 2.1 server is the authorization server** (beta, no extra cost). EveryMoment hosts only the consent screen and the protected resource.

```
ChatGPT ──GET /.well-known/oauth-protected-resource/mcp──▶ everymoment.in   (authorization_servers = Supabase /auth/v1)
ChatGPT ──discovery, /oauth/authorize, PKCE──▶ Supabase Auth ──▶ everymoment.in/oauth/consent?authorization_id=…
                                                      user signs in, Allow ──▶ back to ChatGPT with a code
ChatGPT ──POST /mcp, Authorization: Bearer <Supabase access token>──▶ everymoment.in
```

**How a token is checked** (`features/chatgpt-app/auth.ts`, on every request that carries one):

1. Cheap claim checks run first:
   - `iss` must be this project's `/auth/v1`.
   - The token must not be expired.
   - `role` must be `authenticated` and the user must not be anonymous.
   - A `client_id` must be present. This is what refuses ordinary website session tokens.
2. Then Supabase Auth itself verifies the token with `auth.getUser(token)`. That covers the signature, expiry, deleted or banned users, and disconnected apps. The verified user id must equal `sub`.
3. Finally the OAuth client must be trusted: it is listed in `MCP_OAUTH_CLIENT_IDS`, or every one of its registered redirect URIs is on `MCP_OAUTH_REDIRECT_ORIGINS` (default `https://chatgpt.com`). This means another app the user may have connected can't use /mcp. The consent page also refuses to Allow an untrusted app.

A bad token gets HTTP 401 with `WWW-Authenticate: Bearer resource_metadata=…, error="invalid_token"`. A private tool called with no token returns `AUTH_REQUIRED` with `_meta["mcp/www_authenticate"]`, which makes ChatGPT show its connect step. Identity always comes from the verified token. No tool accepts a user id.

**Why we don't verify signatures locally (no key rotation).** The project still signs tokens with its legacy HS256 secret. All 17 Edge Functions have `verify_jwt` on, and AI Image/AI Video call them with the user's session token. Rotating to an asymmetric key would need those functions changed first. Asking Supabase Auth also makes a disconnect take effect immediately. The cost is one Auth round trip per authenticated call.

**Scopes.** Supabase has no custom scopes, so a connection is all-or-nothing (`email`). Read/write separation is enforced per tool on the server, and publishing will require an explicit confirmation.

**User pages:**
- `/oauth/consent`: sign in (Google or an email link), then Allow / Don't allow.
- `/account/connected-apps`: list connected apps and disconnect them (`auth.oauth.listGrants` / `revokeGrant`).

**Tool:** `get_my_everymoment_account` (OAuth, read-only). It returns the connected email and counts of the wedding and other events the account owns or is a member of. It never returns ids or guest data.

### Supabase dashboard setup (owner, one time)

1. **Authentication → URL Configuration:** Site URL must be `https://everymoment.in`.
2. **Authentication → OAuth Server:**
   - Enable it.
   - Set Authorization Path to `/oauth/consent`.
   - Turn on **Allow dynamic registration**. ChatGPT registers itself, and /mcp plus the consent page only trust clients whose redirect URIs are on chatgpt.com.
3. Check that `https://<ref>.supabase.co/.well-known/oauth-authorization-server/auth/v1` returns JSON.
4. In ChatGPT (developer mode), add an app with MCP URL `https://everymoment.in/mcp` and OAuth authentication. Ask it "which EveryMoment account is connected?"

**Rollback:** disable the OAuth Server toggle. Existing ChatGPT connections then stop working, and the website is unaffected.
