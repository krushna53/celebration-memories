# EveryMoment Wedding ChatGPT app: Milestone 0 audit

Audit date: 2026-12-11. This was a read-only pass. Nothing in the code, the database or production was changed. The only new file is this one.

Brief: `~/Downloads/CLAUDE(5).md`. The repo already has two CLAUDE.md files: the original spec at `/CLAUDE.md` and the as-built notes at `celebration-memories/CLAUDE.md`. The brief says not to overwrite them. **Proposal:** copy the brief to `docs/chatgpt-app/brief.md` and add a one-line pointer to it in `celebration-memories/CLAUDE.md`.

---

## 1. Stack and structure

| Area | What's there |
|---|---|
| Framework | Next.js **15.5.21**, App Router, React 19.1, TypeScript in strict mode |
| Data | Supabase (`@supabase/supabase-js` ^2.45, `@supabase/ssr` ^0.5). 108 migrations in `supabase/migrations/`. 17 Edge Functions |
| Validation | zod ^3.23 |
| Hosting | Netlify (`@netlify/plugin-nextjs` ^5.15, Node 20). Middleware runs as a Netlify Edge Function |
| Layout | `app/` → `features/<area>/` (UI + `actions.ts`) → `services/` (server-only data access) → `lib/` (pure helpers and registries) |
| Tests | Plain `node:test` `.cjs` files in `tests/`. Each one transpiles a TS module in a VM and passes in mocks (see `tests/event-privacy.cjs`). There is no Jest/Vitest and no `npm test` script |
| Rate limiting | No general limiter. `security_failed_attempts` exists, and AI features use per-event counters |
| Production domain | `SITE_URL` = `https://everymoment.in` (`lib/constants.ts`) |

## 2. Wedding data model

There is **no separate "wedding" table.** A wedding is an ordinary `events` row with `category = 'wedding'`.

| Concept | Where it lives |
|---|---|
| Wedding page | `events` row: `slug`, `status` (`draft` \| `active`), `page_status` (`published` \| `unpublished`), `visibility`, `viewing_access` (`public` \| `signed_in` \| `invited_only`), `owner_user_id`, `draft_token`, `template_slug`, `timezone`, `start_at`/`end_at`, `venue_name`/`venue_address`, `dress_code`, `honoree_name` ("Groom & Bride"), `event_title` |
| Sacred Garden design | `events.design_config` (jsonb): the whole create form, cleaned by `features/sacred-garden/lib/design.ts` `cleanDesign()` |
| Wedding functions (Haldi, Mehendi…) | In Sacred Garden these are only **free text**: `design_config.program`, one `Time \| Event` per line. They have no date, venue or description. Separately, `event_schedule_items` (with a `day_label` for multi-day events) powers the Event Day schedule |
| RSVP settings | `events.rsvp_config`, typed by `lib/rsvp-config.ts`. Built-in fields: phone, email, adults, children, mealPreference, comments. Up to 10 custom questions (text, long_text, choice, yes_no). Answers are stored in `rsvps.answers` |
| Guests / RSVPs | `invitees`, `rsvps`, plus `photos`/`videos`/`audio`/`guestbook`. **Out of scope for MCP** |
| Accounts | Supabase Auth user + `admins` (role `owner` \| `client`) + `admin_event_memberships` (admin, event, role). A trigger `event_security.assign_first_host` sets `events.owner_user_id` from the first membership |
| Templates | Code registry, not a table: `lib/template-catalog.ts` (31 entries). Fields include `occasions`, `premium`, `thumbnail` and an optional `access` (private templates). `canUseTemplate()` handles the access check |
| Publish / billing | `activate_free_event(eid, buyer)` RPC: one free event per verified account, atomic. `plan_orders` with `confirm_plan_order` / `apply_plan_order`. `wizard_payments`. Stripe, Razorpay, Cashfree and CCAvenue webhooks all call `claimDraftEvent()`. Promo codes go through `redeemPromoCode` |

**Legacy, not canonical:** `/wedding/<slug>` + `POST /api/website` store the form in **Netlify Blobs** under an edit key, with no account. The current `/wedding-websites/create` page now publishes into wizard drafts instead. **The MCP must not use the Blobs path.**

## 3. Current create → edit → preview → publish → share flow

1. **Create.** `/wedding-websites/create` (Sacred Garden editor) or `/start` → Occasion "Wedding". `startWeddingDraftAction` → `createDraftEvent()` inserts `events` (`status='draft'`, random `draft_token`, slug `draft-xxxx`), then sets `category=wedding`, `template_slug=sacred-garden`, `wizard_goals=['website']`.
2. **Edit.** Wizard steps for a wedding: occasion → goals → card → basics → **design** (Sacred Garden) → rsvp-form → timeline → gallery → template → ai-image → slideshow → review. Each step is a Server Action gated by `requireDraftEvent(token)`. Possession of the token is the credential. `applyDesign()` (private, in `features/sacred-garden/actions.ts`) validates the date and slug, checks `assertTemplateAllowed`, and writes the event columns plus `design_config`.
3. **Preview.** `/start/<token>/preview/<template>` and `/events/<slug>/preview/<tpl>`. Middleware sets an `em_draft_preview` cookie from the draft token so a private draft renders for its host only.
4. **Account.** `/start/<token>/account` offers sign-up (email/password or Google) or linking to an already signed-in account. It creates or updates the `admins` row and the membership, and the trigger sets `owner_user_id`. Platform-owner accounts are refused.
5. **Publish = go live** (`status draft → active`). Three ways:
   - the free allowance (`claimFreeAccessAction` → `activate_free_event`, which needs a verified email)
   - a promo code
   - paid checkout, where the provider webhook calls `claimDraftEvent`

   After that, `page_status` is the host's published/unpublished toggle in the dashboard.
6. **Share.** Public URL `https://everymoment.in/events/<slug>`. Editing continues in `/admin` (e.g. `/admin/wedding-design` → `saveEventDesignAction`, gated by `requireAdminForEvent`).

## 4. Authentication today

- Supabase Auth, using email/password and Google OAuth (`signInWithOAuth`). Sessions use `@supabase/ssr` cookies. `app/auth/callback` exchanges the code.
- Authorization is enforced in application code with the service-role client. RLS is on, with no public policies. The core checks are `getCurrentAdmin()`, `requireAdminForEvent()`, `adminForEvent()` and `eventPermissions()`.
- **Gap for MCP:** every one of these reads identity from **cookies** (`supabaseServer().auth.getUser()`). An MCP request carries a Bearer token and no cookies, so each check needs an identity-explicit variant that takes `userId`. We should **not** fake cookies.
- There is **no OAuth authorization server** today. EveryMoment is an OAuth *client* of Google, not a provider.

## 5. Hosting constraints

- Netlify serverless functions have a short synchronous time limit, and the repo has a history of moving long work to Supabase Edge Functions. Every planned MCP tool is a short DB operation, so this is fine.
- OpenAI's docs say Streamable HTTP is required, a stateless JSON-response mode is the documented pattern, and "serverless, container, edge, or traditional" hosting is acceptable. **A stateless `app/mcp/route.ts` on Netlify fits.** No SSE sessions or sticky state are needed.
- Middleware runs on almost every path. Today it only sets cookies, which is harmless, but `/mcp` and `/.well-known/*` should be excluded explicitly.
- **Shared DB risk** (known from earlier sessions): local dev points at the **production** Supabase project. Two-user isolation tests and any migration testing must run on a Supabase **branch** or a separate dev project.

## 6. Proposed MCP location and runtime

Put it **inside the Next.js app as a Route Handler**, not as a separate service, so it reuses `services/` directly (the brief's requirement #1).

```
app/mcp/route.ts                                   POST/GET/DELETE → stateless StreamableHTTP (JSON responses)
app/.well-known/oauth-protected-resource/route.ts  RFC 9728 metadata
app/.well-known/openai-apps-challenge/route.ts     domain verification (M7)
features/chatgpt-app/                              (or lib/mcp/, matching repo style)
  server.ts        builds McpServer, registers tools
  auth.ts          Bearer validation → { userId, scopes } (JWKS, iss, aud, exp, scope)
  tools/*.ts       one file per tool; thin, calls services only
  schemas.ts       strict zod inputs/outputs
  errors.ts        AUTH_REQUIRED | ACCESS_DENIED | … → safe messages
  observability.ts correlation id, tool, duration, outcome (no tokens/PII)
services/wedding-mcp.ts (or services/wedding-drafts.ts) identity-explicit service functions
```

Fallback: if the Netlify plugin turns out to mishandle the streamable transport (checked in M1 with MCP Inspector against a deploy preview), move the same `features/chatgpt-app/` code behind a tiny Node server in `mcp-server/`.

Package: `@modelcontextprotocol/sdk` (exact version pinned in M1 after checking it supports the Web-standard Request/Response transport and zod 3). Add `jose` for JWT/JWKS validation in M2.

## 7. OAuth recommendation

**Recommended: use Supabase Auth's OAuth 2.1 server ("Supabase as an OAuth provider") as the authorization server.**

- It keeps one identity system. The OAuth `sub` *is* the existing `auth.users.id`, so there is no new identity table and no way to silently attach to someone else's account.
- It provides authorization code + PKCE S256, dynamic client registration (DCR), and asymmetrically signed JWT access tokens we can verify via JWKS.
- We would host only the **consent page** (`app/oauth/consent/page.tsx`). It reuses the existing login form, then shows "Allow ChatGPT to manage your EveryMoment weddings". This is ~1 page plus config. We do **not** write our own token endpoint.

Must be verified at the start of M2, because I couldn't confirm these from here:

1. Whether this Supabase project has the OAuth server enabled and **asymmetric JWT signing keys**. This is a dashboard change, so it needs owner approval.
2. Whether Supabase honours ChatGPT's `resource` parameter in `aud`. If not, we validate `iss` + `client_id` against the registered ChatGPT client instead, and document that.
3. RFC 9207 `iss` in responses. This decides which ChatGPT redirect URI is used.
4. DCR vs CIMD. OpenAI prefers CIMD. Supabase supports DCR, which ChatGPT also accepts.

Fallback: a small self-hosted AS in the app (authorize/token/register/jwks routes). That is more code and more security surface, so it's only worth it if Supabase's server fails one of the checks above.

Other auth rules:

- Scopes: `weddings:read`, `weddings:write`, `weddings:publish`.
- Public tools are `noauth`. Private tools get `oauth2` plus a runtime `_meta["mcp/www_authenticate"]` challenge.
- Platform-owner accounts are refused, matching the wizard.
- A user's first authenticated call creates their `admins` client row only if missing. This reuses the logic in `claimDraftEventAsNewAdminAction`, extracted to a service.
- Disconnect = revoke the grant (Supabase-managed). The consent page links to manage connected apps.

## 8. Tool → feature mapping

| Tool | Backing today | Status |
|---|---|---|
| `list_wedding_templates` | `TEMPLATE_CATALOG`, filtered to no `access`, plus wedding-relevant entries | ✅ M1 |
| `get_wedding_template` | same + `thumbnail` + `/templates` preview URL | ✅ M1 |
| `get_wedding_creation_requirements` | derived from `applyDesign` + `cleanDesign` rules | ✅ M1 |
| `create_wedding_draft` | `createDraftEvent` + `applyDesign` + a new identity-explicit "add to account" | ✅ M3: needs refactor (see §9) |
| `update_wedding_details` | `applyDesign(event, patch, wizard=true)` with a strict allowlist | ✅ M3 |
| `manage_wedding_events` | `design_config.program` (time + title only) **or** `event_schedule_items` | ⚠️ **owner decision**: no per-function date/venue in Sacred Garden today |
| `configure_wedding_rsvp` | `events.rsvp_config` + `buildRsvpSchema` validation | ✅ M4 |
| `get_my_weddings` / `get_my_wedding` | `admin_event_memberships` (by userId) + `events` | ✅ M3 |
| `get_wedding_preview` | preview needs a draft-token cookie today | ⚠️ needs a **sign-in-gated** preview URL. A draft token must never be put into a ChatGPT transcript |
| `publish_wedding_website` | `activate_free_event` if the account's free event is unused. Otherwise return the website's checkout/plan URL | ⚠️ paid publish stays on the website (OpenAI guidelines: external checkout) |
| Guest list / RSVP answers / media | n/a | ❌ deferred (brief forbids in v1) |

## 9. Files likely created / changed

**New:** the `app/mcp/route.ts`, `app/.well-known/*`, `app/oauth/consent/page.tsx` and `features/chatgpt-app/**` files above, `services/wedding-mcp.ts`, `tests/chatgpt-app-*.cjs`, `docs/chatgpt-app/*.md`, and a migration (M3, **not applied** without approval) for `mcp_idempotency_keys` + `mcp_audit_log` with RLS on and no anon/authenticated grants.

**Changed (small, behaviour-preserving refactors):**

- `features/sacred-garden/actions.ts`: move `applyDesign()` into a service so the wizard, dashboard and MCP share it. ⚠️ This file has **uncommitted changes from other work** in the working tree, so that work needs to be committed first.
- `features/start/actions/event.ts`: extract the "create client admin + add draft to account" logic into a `userId`-taking service.
- `services/admin-auth.ts` / `services/event-access.ts`: add `adminForUserAndEvent(userId, eventId)` next to the cookie versions.
- `middleware.ts`: exclude `/mcp` and `/.well-known`.
- `package.json` / `package-lock.json`: add `@modelcontextprotocol/sdk` and `jose`, pinned. ⚠️ Both are already modified in the working tree.
- `.env.example`: `MCP_RESOURCE_URL`, `OAUTH_ISSUER_URL`, `MCP_RATE_LIMIT`, `MCP_LOG_LEVEL` as placeholders only. Supabase vars are reused.

## 10. Risks and decisions for the owner

1. **Functions model.** For Haldi/Mehendi/…, should the MCP write (a) Sacred Garden `program` lines (what the page shows today, time + name only), (b) `event_schedule_items` (has more structure, but Sacred Garden doesn't render it), or (c) a new per-function structure in `design_config` plus a renderer change? Recommendation: **(a) for v1**, and state the limit honestly in the tool description.
2. **Template scope.** Should we list only Sacred Garden (the only wedding *design editor*), or also the general section-stack templates tagged `wedding` (Ivory Blush/Emerald Vow etc.)? Today `applyDesign` forces `sacred-garden`. Recommendation: **list all public wedding-tagged templates. Drafts are created on Sacred Garden, or on the chosen general template without a Sacred Garden design.** This needs a decision.
3. **Publish via ChatGPT.** Should it only use the free allowance, with paid plans as a link to the website? (Recommended.)
4. **OAuth provider.** Do you approve enabling Supabase's OAuth 2.1 server and asymmetric JWT keys on the production project? This affects existing sessions only if keys are rotated incorrectly, so it needs a careful rollout.
5. **Test environment.** Local dev hits prod, so may we create a Supabase branch (it costs money; it would go through `confirm_cost`) or a separate dev project for M2–M5 isolation tests?
6. **Uncommitted work.** ~45 modified files from other work are in the tree, several of them in files this plan touches. Should that be committed first?
7. **Submission inputs (M7)** that only you can provide: a verified OpenAI publisher identity, a reviewer test account without MFA or email codes, a support URL, privacy/terms URLs that cover ChatGPT data handling, a demo video, and the logo.
8. **Commerce guideline.** OpenAI's plugin guidelines restrict in-app commerce. Paid plans must stay as an external link to everymoment.in. I'll re-check the exact wording before M5.

## 11. Milestone plan (after approval)

| Milestone | Scope | Exit check |
|---|---|---|
| **M1** | `/mcp` route (stateless, JSON), 3 public tools, annotations (`readOnlyHint: true, destructiveHint: false, openWorldHint: false`), unit tests, MCP Inspector run locally + on a Netlify deploy preview | Inspector lists and calls tools; `tsc` + `next build` pass; site unaffected |
| **M2** | Supabase OAuth server + consent page, PRM metadata, Bearer validation, `whoami`-style probe tool, scope checks | Linking works from ChatGPT dev mode; expired/forged/wrong-aud tokens are rejected |
| **M3** | Service refactors, create/update/list/get tools, idempotency + audit migration (on a branch first) | Two-user isolation tests pass on a branch DB |
| **M4** | Functions (per decision 1), RSVP config, sign-in-gated preview | No guest PII in any output; validation tests |
| **M5** | Publish (free allowance) + checkout link fallback | Duplicate/failed publish never returns a URL |
| **M6** | Optional UI (`text/html;profile=mcp-app`, exact CSP) | Desktop + mobile ChatGPT |
| **M7** | Production endpoint, domain challenge, submission pack | Stops before submission if any inputs from §10.7 are missing |
