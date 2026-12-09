# "everymoment login" in Claude

Anyone with an EveryMoment host account can use Claude (Claude Code or
the Claude app) to post EveryMoment pages to **their own** LinkedIn:

1. In Claude: **everymoment login**
2. Claude replies with a link and a code, e.g. `WXYZ-4821`.
3. The link opens EveryMoment's login page in the browser. Sign in with
   email + password (or Google), check the code matches, click
   **Approve Claude**. The password is typed on EveryMoment's website,
   never in the Claude chat.
4. Back in Claude, say **done**. Claude confirms who you're logged in as
   and whether your LinkedIn is connected. If it isn't, it gives the link
   to connect it (Dashboard → Share on LinkedIn → Connect LinkedIn).
5. **share https://everymoment.in/… on LinkedIn**. Claude previews the
   page (screenshot of the first screen), proposes a caption, and posts to
   **your** profile after you confirm.

**everymoment logout** logs that Claude session out. A login lasts for
that Claude session; after restarting Claude, log in again.

## How it works

| File | What it does |
|---|---|
| `app/api/mcp/everymoment/route.ts` | The connector address: `https://everymoment.in/api/mcp/everymoment`. Gives each Claude session an id (`Mcp-Session-Id`). |
| `services/everymoment-mcp.ts` | The tools: `everymoment_login`, `everymoment_status`, `everymoment_logout`, `preview_page`, `share_page` |
| `services/claude-sessions.ts` | Login codes and which user each Claude session belongs to |
| `app/claude/connect/page.tsx` + `features/claude-connect/` | The browser page: sign in, check the code, approve |
| `supabase/migrations/20261209100000_claude_sessions.sql` | Table `claude_sessions` (only a hash of each session id is stored) |
| `tests/claude-login.cjs` | Tests |

It reuses the LinkedIn connection each user already made on the website
(`social_connections`, see `docs/linkedin-per-user-sharing.md`). Nothing
new is needed in `.env`.

Safety:
- The connector needs no secret, but does nothing until someone logs in.
- Codes expire after 10 minutes and work once.
- The approve page tells people to approve only a code they asked for
  themselves.
- Posts only go to the logged-in person's own LinkedIn, and only for
  EveryMoment pages.

This is separate from the owner-only connector
(`docs/social-share-connector.md`), which posts with the site's own token.

## Adding the connector

**Claude Code (this project):** add to `.mcp.json`:

```json
"everymoment": {
  "type": "http",
  "url": "https://everymoment.in/api/mcp/everymoment"
}
```

**Local testing** (dev server running):

```
claude mcp add --transport http --scope user everymoment-local http://127.0.0.1:3000/api/mcp/everymoment
```

Login links then point at `http://localhost:3000/claude/connect`. For
Google sign-in there, `http://localhost:3000/**` must be in Supabase →
Authentication → Redirect URLs.

**Claude app:** Settings → Connectors → Add custom connector → name
"EveryMoment", URL `https://everymoment.in/api/mcp/everymoment`.
