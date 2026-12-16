# Share on LinkedIn (each user's own profile)

> Instagram works the same way and can post at the same time: see `docs/instagram-sharing.md`.

Every signed-in host (owner or client admin) can connect **their own**
LinkedIn account once, then post EveryMoment pages to their own profile
from **Dashboard → Share on LinkedIn** (`/admin/linkedin`). A post is a
screenshot of the page's first screen, the caption they write, and the link.
They always see the post and confirm before it goes out.

This is separate from the Claude Code connector
(`docs/social-share-connector.md`), which posts with EveryMoment's own
token from `.env`.

## How it works

1. **Connect (once, then about every 60 days).** The user clicks *Connect
   LinkedIn*, approves on LinkedIn's own page, and is sent straight back.
   LinkedIn requires this step: an app can only post for someone who
   approved it on LinkedIn.
2. Their token is saved in **Firebase** (Firestore collection
   `social_connections`), **encrypted** with `SOCIAL_TOKEN_KEY`. Only server
   code reads it, just before posting.
3. **Share.** They pick a page (or arrive from a *Share on LinkedIn*
   button with the page filled in), press *Preview* to get the screenshot
   and a draft caption, edit it, and press *Post to LinkedIn*, then
   *Yes, post it*.
4. LinkedIn tokens last about 60 days and LinkedIn doesn't let ordinary
   apps renew them automatically. When one expires, the page shows
   *Reconnect LinkedIn*.
5. *Disconnect* deletes the saved token straight away.

| File | What it does |
|---|---|
| `lib/firebase-admin.ts` | Firebase (Firestore) connection, using the `FIREBASE_*` values |
| `lib/token-crypto.ts` | Encrypts/decrypts tokens (AES-256-GCM) |
| `lib/linkedin-oauth.ts` | LinkedIn sign-in links and token exchange |
| `app/api/linkedin/connect`, `app/api/linkedin/callback` | The connect flow |
| `services/social-connections.ts` | Reads/saves/deletes a user's connection (Firestore) |
| `features/linkedin-share/actions.ts` | Preview, post and disconnect |
| `features/linkedin-share/linkedin-share-panel.tsx` | The share screen |
| `features/linkedin-share/share-on-linkedin-button.tsx` | Button to drop next to any page |
| `app/admin/(dashboard)/linkedin/page.tsx` | The dashboard page |
| `tests/linkedin-per-user.cjs` | Tests (`node --test tests/linkedin-per-user.cjs`) |

Posting reuses `postPageToLinkedIn` and the screenshot code in
`services/social-share.ts`.

## Setup

### 1. LinkedIn app

Use your existing LinkedIn developer app (or create one linked to the
EveryMoment page):

1. **Products** tab: make sure **Share on LinkedIn** and **Sign In with
   LinkedIn using OpenID Connect** are added. Both are self-serve; no
   review is needed for users to post to their own profiles.
2. **Auth** tab, *Authorized redirect URLs*: add every address the site
   runs on, exactly:
   - `http://localhost:3000/api/linkedin/callback`
   - `https://everymoment.in/api/linkedin/callback`
   - a deploy preview, if you want to test there
3. **Auth** tab: copy the **Client ID** and **Primary Client Secret**.

### 2. Environment variables

In `.env` (local) and Netlify (live):

| Variable | Value |
|---|---|
| `LINKEDIN_CLIENT_ID` | From the app's Auth tab |
| `LINKEDIN_CLIENT_SECRET` | From the app's Auth tab. Keep it secret. |
| `SOCIAL_TOKEN_KEY` | A long random key for encrypting tokens: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Never change it casually: every user would have to reconnect. |
| `LINKEDIN_REDIRECT_URI` | Optional. Only if the callback address must differ from `<site>/api/linkedin/callback`. |

Restart `npm run dev` / redeploy afterwards. Without these, the page says
LinkedIn sharing isn't set up and nothing else is affected.

### 3. Firebase

Uses the Firestore database of the Firebase project in `FIREBASE_PROJECT_ID`
(service account in `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY`). See
`docs/claude-everymoment-login.md` for the Firestore rules.

### 4. Try it

Open `/admin/linkedin`, click *Connect LinkedIn*, approve, then preview
and post a page.

## Adding a share button to a page

```tsx
import { ShareOnLinkedInButton } from "@/features/linkedin-share/share-on-linkedin-button";

<ShareOnLinkedInButton url={`${SITE_URL}/events/${event.slug}`} />
```

It opens the share screen with that page filled in. Use it in dashboard
screens a host owns (their event, wedding site, gallery). Pages don't
each need their own share logic.

## Privacy

Mention in the privacy policy that users can connect LinkedIn to post
their pages, that EveryMoment stores an encrypted access token and their
LinkedIn name and member ID for this (in Google Firebase), posts only when
they press Post, and deletes it when they disconnect.
