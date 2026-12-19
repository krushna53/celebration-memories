# EveryMoment in Claude: sign in once, post to your own LinkedIn and Instagram

Anyone with an EveryMoment host account can use Claude (Claude Code or the
Claude app) to share EveryMoment pages on **their own** LinkedIn. They
sign in **once**; Claude remembers it and doesn't ask again.

## For users

1. Add the connector (once):
   - **Claude Code in this project:** it's in `.mcp.json` as `everymoment`.
     Elsewhere: `claude mcp add --transport http everymoment https://everymoment.in/api/mcp/everymoment`
   - **Claude app:** Settings → Connectors → Add custom connector → URL
     `https://everymoment.in/api/mcp/everymoment`
2. The first time, Claude opens the browser (in Claude Code: `/mcp` →
   **everymoment** → **Authenticate** if it doesn't open by itself).
3. On EveryMoment's page: sign in with **email + password** (or Google),
   then click **Allow & connect LinkedIn**. LinkedIn opens, approve it,
   and you're brought back and finished automatically. The password is
   only ever typed on EveryMoment's website, never in Claude.
   Instagram (Business/Creator accounts): click **Connect Instagram** on
   the same page. See `docs/instagram-sharing.md`.
4. Back in Claude: *"share https://everymoment.in/samples on LinkedIn"*
   (or *"…on LinkedIn and Instagram"* to post to both at once).
   Claude shows the screenshot and caption, and posts to **your** profile
   after you confirm.

How long it lasts:
- **Claude's sign-in** renews itself silently; it only ends if it's
  unused for 90 days, or with *"log me out of EveryMoment"*.
- **LinkedIn** connections last about 60 days (LinkedIn's rule). When it
  runs out, Claude says so with a one-click link to reconnect.

## Where things are stored

**Logins stay in Supabase** (with the rest of EveryMoment's accounts).
**Each user's LinkedIn token is in Firebase.**

| Where | What | Protection |
|---|---|---|
| Supabase `oauth_clients` | Claude apps that registered (Claude Code, Claude app) | No secrets |
| Supabase `oauth_codes` | One-time sign-in codes, 5 minutes | Stored as SHA-256 hashes |
| Supabase `oauth_tokens` | Claude's passes: access (1 hour) and refresh (90 days, rotating) | Stored as SHA-256 hashes |
| Firebase `social_connections` | Each user's LinkedIn token, name, expiry (`<userId>__linkedin`) | Token encrypted with `SOCIAL_TOKEN_KEY` |

Firebase uses the service account in `.env` (`FIREBASE_PROJECT_ID`,
`FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`). Put the private key in
**straight** quotes (`"…"`): curly quotes from copy-paste (`“…”`) break it.

**Passwords are never stored by this feature.** Sign-in itself is the
existing Supabase login.

**Firestore rules:** only server code uses these collections. Make sure
your rules deny client access (Firebase console → Firestore → Rules):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} { allow read, write: if false; }
  }
}
```

(If other parts of your app read Firestore from the browser, keep their
rules and just make sure `social_connections` stays closed.)

## How it works (standard connector sign-in, OAuth 2.1 + PKCE)

| Step | File |
|---|---|
| Claude without a pass gets 401 + where to sign in | `app/api/mcp/everymoment/route.ts` |
| Login discovery | `app/.well-known/oauth-protected-resource/…`, `app/.well-known/oauth-authorization-server` |
| Claude registers itself | `app/api/oauth/register` |
| Sign in, Allow, LinkedIn in one visit | `app/oauth/authorize/page.tsx`, `features/oauth-consent/` |
| Code → pass, silent renewals | `app/api/oauth/token` |
| Codes, passes, logout (Supabase) | `services/oauth-server.ts`, `supabase/migrations/20261209150000_oauth_logins.sql` |
| Tools Claude sees | `services/everymoment-mcp.ts` (`everymoment_status`, `everymoment_logout`, `preview_page`, `share_page`) |
| Tests | `tests/claude-oauth.cjs` |

## Setup

1. `.env` / Netlify already need: `LINKEDIN_CLIENT_ID`,
   `LINKEDIN_CLIENT_SECRET`, `SOCIAL_TOKEN_KEY` (see
   `docs/linkedin-per-user-sharing.md`) and the three `FIREBASE_*` values.
   For Instagram also `META_APP_ID`, `META_APP_SECRET` and `META_INSTAGRAM_CONFIG_ID`
   (`docs/instagram-sharing.md`).
2. Firestore must be created in the Firebase project (Firebase console →
   Firestore Database → Create database), with the rules above.
3. Supabase → Authentication → Redirect URLs: `http://localhost:3000/**`
   for testing Google sign-in locally.

**Local testing:**

```
claude mcp add --transport http --scope user everymoment-local http://localhost:3000/api/mcp/everymoment
```
