# Share on Instagram (each user's own account)

Works exactly like LinkedIn sharing (`docs/linkedin-per-user-sharing.md`)
and can post to **both at the same time**:

- Dashboard: `/admin/linkedin` ("Share on LinkedIn & Instagram") → connect
  each account once → pick a page → tick LinkedIn and/or Instagram → post.
- Claude: *"share https://everymoment.in/samples on LinkedIn and Instagram"*.
  With no platform named, Claude posts to every account that's connected.
  If one fails, the other still goes out and Claude says which one failed.

Each user's Instagram token is stored encrypted (AES-256-GCM,
`SOCIAL_TOKEN_KEY`) in Firestore, `social_connections/<userId>__instagram`,
next to the LinkedIn one. Logins stay in Supabase.

## Things to know

- Only **Business or Creator** Instagram accounts can be posted to
  (a personal account can switch for free in the Instagram app:
  Settings → Account type and tools).
- Instagram posts need an image, so the page screenshot is always used
  (1440×756, inside Instagram's size rules). The page link goes in the
  caption, but Instagram doesn't make caption links clickable.
- Instagram allows 50 posts a day per account.
- Connecting uses Meta's **Unified login** (the only Instagram setup Meta
  gives new apps). The person logs in with Instagram or Facebook, picks
  their business portfolio and ticks the Instagram account to share.
- The token never expires, so nobody has to reconnect unless they remove
  the app's access in Meta.

## Setup (Meta app)

1. <https://developers.facebook.com/apps> → your app → **Use cases** →
   add **Manage messaging & content on Instagram** → **Customize** →
   **API setup with Unified login**.
2. Connect a **business portfolio** when asked (free; create one if needed).
3. **1. Configure your app** → **Create new configuration** → keep the
   default template (System-user access token, never expires, includes
   `instagram_content_publish`) → **Create from template**. Copy the
   configuration's **ID**.
4. Same section → **Redirect URL** → save each of:
   - `https://everymoment.in/api/instagram/callback`
   - `http://localhost:3000/api/instagram/callback` (for local testing; if
     Meta refuses it, test through an https tunnel such as ngrok and set
     `META_INSTAGRAM_REDIRECT_URI` to that URL)
5. **App settings → Basic** → copy the **App ID** and **App secret**
   (Meta asks for your Facebook password before showing the secret).
6. Put them in `.env` and on Netlify (Site configuration → Environment
   variables), then restart / redeploy:

   ```
   META_APP_ID=
   META_APP_SECRET=
   META_INSTAGRAM_CONFIG_ID=
   # optional:
   META_INSTAGRAM_REDIRECT_URI=
   META_GRAPH_VERSION=v26.0
   ```

7. **Testing:** while the app is in Development mode, only people with a
   role on the app (App roles → Roles) can connect.
8. **For everyone:** App Review for advanced access to `instagram_basic`
   and `instagram_content_publish` (Meta wants a screencast of connect +
   post and a privacy policy URL; business verification may be needed),
   then publish the app.

If any of the three values is empty, the Instagram option simply doesn't
show; LinkedIn keeps working.

## Files

- `lib/instagram-oauth.ts` — Unified login URL, code → token, shared account
- `app/api/instagram/connect`, `app/api/instagram/callback` — connect flow
- `services/instagram-account.ts` — load token, post a photo (graph.facebook.com)
- `services/everymoment-mcp.ts` — Claude's `share_page` (`platforms`)
- `features/linkedin-share/` — dashboard panel and actions
- `tests/instagram.cjs` — `node --test tests/instagram.cjs`
