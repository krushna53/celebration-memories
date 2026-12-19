# EveryMoment Social Share connector

A custom connector for Claude Code (in this project only) that posts EveryMoment pages to
EveryMoment's own **Facebook Page**, **Instagram** account and your
personal **LinkedIn** profile.

Once it's set up you can say things like *"share the Karan & Ananya
sample site on LinkedIn"*. Claude takes a screenshot of the page, writes a
caption and shows you both. It posts only after you say yes.

**What a post looks like:** the caption, the page link on its own line
(👉 https://everymoment.in/...), and a screenshot of the page's first screen (what a visitor sees on opening it).
If you ask for the "link" style instead, the post is a normal link preview
card.

| Platform | Screenshot style (default) | Link style |
|---|---|---|
| LinkedIn | Screenshot of the first screen + caption + link | Link card |
| Facebook Page | Screenshot of the first screen as a photo post + caption + link | Link card |
| Instagram | The page's preview photo + caption (link as plain text). Instagram wants square-ish photos, so it doesn't get the wide screenshot. | Same |

Screenshots come from Microlink, a screenshot service. It works without
an account for about 50 screenshots a day. For more, get a free key at
<https://microlink.io> and set `MICROLINK_API_KEY`.

## What's in the code

| File | What it does |
|---|---|
| `app/api/mcp/[secret]/route.ts` | The connector's web address. Only answers when the URL contains the right secret, otherwise 404. |
| `services/social-share-mcp.ts` | The MCP protocol and the three tools Claude sees. |
| `services/social-share.ts` | The actual posting to Facebook, Instagram and LinkedIn. |
| `tests/social-share-mcp.cjs` | Tests with the social networks mocked (`node --test tests/social-share-mcp.cjs`). |

Tools:

- **list_social_accounts**: which accounts are set up, and whether the LinkedIn token works.
- **preview_page**: the page's title and description, plus a screenshot link to check.
- **share_page**: posts the page, as a screenshot (default) or a link card. Claude is told to confirm with you first.

Safety:

- Only `https` pages on your own site can be posted.
- Each platform is optional. One that isn't set up is skipped with a message, and a failure on one doesn't stop the others.

## 1. Facebook Page + Instagram

You need an EveryMoment **Facebook Page**. The Instagram account has to be
a **Professional** account (Business or Creator) and **linked to that
Page**. Link it in Instagram → Settings → Account type and tools, or from
the Page's settings.

1. Go to <https://developers.facebook.com>, then **My Apps → Create App**,
   type **Business**.
2. In the app, add **Facebook Login for Business** and **Instagram**
   (the "API setup with Facebook login" option).
3. Open **Tools → Graph API Explorer** and pick your app. Click
   **Generate Access Token** with these permissions:
   `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`,
   `instagram_basic`, `instagram_content_publish`, `business_management`.
4. Make the token long-lived. Open **Tools → Access Token Debugger**,
   paste the token, and click **Extend Access Token**.
5. In the Graph API Explorer, using the long-lived token, run:
   - `me/accounts`. Copy your Page's `id` into **FACEBOOK_PAGE_ID** and its
     `access_token` into **FACEBOOK_PAGE_ACCESS_TOKEN**. A Page token made
     from a long-lived user token doesn't expire.
   - `<FACEBOOK_PAGE_ID>?fields=instagram_business_account`. Copy the `id`
     into **INSTAGRAM_ACCOUNT_ID**.

The app can stay in **Development mode**. Because it only posts to
accounts you manage, it doesn't need Meta's App Review.

Instagram posts are photos. The connector uses the page's preview image
(`og:image`), or an `image_url` you give it. It must be a public JPEG or
PNG. The page link goes in the caption as plain text, because Instagram
doesn't make caption links clickable.

## 2. LinkedIn (your personal profile)

1. Go to <https://www.linkedin.com/developers/apps> and click **Create
   app**. LinkedIn asks for a company page to link the app to; the
   EveryMoment page works.
2. On the app's **Products** tab, add **Share on LinkedIn** and **Sign In
   with LinkedIn using OpenID Connect**. Both are self-serve.
3. Go to **Docs and tools → OAuth Token Tools** (Token generator) and
   create a token with the scopes `openid`, `profile` and `w_member_social`.
   Copy it into **LINKEDIN_ACCESS_TOKEN**.
4. Optionally, set **LINKEDIN_PERSON_ID**. If you leave it out, the
   connector looks up your id with the token.

**The LinkedIn token lasts about 60 days.** When posting starts failing
with a 401 error, make a new token (step 3) and update the env var.

### Posting as the EveryMoment company page

By default posts go to the personal profile of whoever made the token.
To post as the **EveryMoment page** instead:

1. Apply for LinkedIn's **Community Management API**. LinkedIn wants it on
   a **separate developer app** linked to the EveryMoment page. Create a
   new app, add the *Community Management API* product, and fill in the
   access form. LinkedIn checks your business email, the organisation and
   the website domain, and a Super admin of the page must verify the app.
   Approval can take from days to a few weeks.
2. Once approved, generate a token **from that new app** with the
   `w_organization_social` scope, signed in as a page admin.
3. Find the page's numeric id. It's in the page admin URL:
   `linkedin.com/company/<id>/admin/`.
4. Set `LINKEDIN_ACCESS_TOKEN` to the new token and
   `LINKEDIN_ORGANIZATION_ID` to that id. No code change is needed.
   `list_social_accounts` will then say *posts as the company page*.

## 3. Netlify environment variables

Go to Netlify → your site → **Site configuration → Environment
variables** and add:

| Variable | Value |
|---|---|
| `SOCIAL_MCP_SECRET` | A long random secret (at least 32 characters). Generate one with `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"` |
| `FACEBOOK_PAGE_ID` | From step 1 |
| `FACEBOOK_PAGE_ACCESS_TOKEN` | From step 1 |
| `INSTAGRAM_ACCOUNT_ID` | From step 1 |
| `LINKEDIN_ACCESS_TOKEN` | From step 2 |
| `LINKEDIN_PERSON_ID` | Optional |
| `LINKEDIN_ORGANIZATION_ID` | Optional. Set it to post as the EveryMoment company page (see above) |
| `MICROLINK_API_KEY` | Optional. For more than about 50 screenshots a day |
| `SOCIAL_SHARE_ALLOWED_HOSTS` | Optional. Comma-separated hosts allowed to be posted. Defaults to everymoment.in and www.everymoment.in. Set it to a deploy-preview host to test there. |
| `META_GRAPH_VERSION` | Optional, default `v25.0` |
| `LINKEDIN_API_VERSION` | Optional, `YYYYMM`, default `202610`. LinkedIn retires versions after about a year, so bump it if LinkedIn says the version isn't supported. |

Then redeploy. **Leave `SOCIAL_MCP_SECRET` unset and the connector is
switched off.**

For local testing, put the same variables in `.env`.

## 4. Use it in Claude Code (this project only)

The connector is registered in this repo's `.mcp.json`, so Claude Code
offers it **only when it's opened in this project folder**. It isn't
added to your Claude account or to any other project:

```json
{
  "mcpServers": {
    "everymoment-social": {
      "type": "http",
      "url": "https://everymoment.in/api/mcp/${SOCIAL_MCP_SECRET}"
    }
  }
}
```

The secret isn't written in the file: Claude Code fills in
`${SOCIAL_MCP_SECRET}` from your computer's environment. So `.mcp.json`
is safe to commit, and each person who should be able to post sets the
variable on their own computer (same value as in Netlify):

- **Windows (PowerShell), once:**
  `setx SOCIAL_MCP_SECRET "<the secret>"`
  Then close and reopen the terminal / VS Code.
- **Mac/Linux:** add `export SOCIAL_MCP_SECRET="<the secret>"` to `~/.zshrc` or `~/.bashrc`.

The first time Claude Code starts in the project, it asks whether to
trust the project's MCP servers. Approve **everymoment-social**. Then try
*"Which social accounts are set up?"*

Teammates who don't set the variable simply don't get a working
connector. Nothing breaks.

**Keep the URL private.** The secret in it is the only password. To revoke
access, change `SOCIAL_MCP_SECRET` in Netlify, redeploy, and update the
variable on the computers that should still post.
