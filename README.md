# Celebration Memories

Premium, multi-event digital invitation & memory-sharing platform.
First event: **Mahesh J. Shah's 75th Birthday Celebration**, hosted by
**Jagruti Shah** — though as of this update, all of that is editable
from the admin dashboard rather than hardcoded. See "Admin content
management" below.

See `CLAUDE.md` in the project root for the full product spec and phased
delivery plan.

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS v4 · Supabase ·
Framer Motion · GSAP.

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in your Supabase project values
npm run dev
```

See `supabase/README.md` for how to provision the database (migrations +
seed data).

## API keys reference

Every optional third-party integration on this platform degrades
gracefully when its key is unset — the relevant admin page just shows
a "not configured" message instead of erroring, and nothing else is
affected. Nothing below is required to run the core platform (events,
RSVP, guest uploads, admin dashboard); each row is independently
optional. See each feature's own README section (linked) for full
setup steps — this table is just the fast lookup.

| Env var | What it's for | Get it at | Set it in |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Required — the database/storage/auth backend itself, not optional | Your Supabase project → Settings → API | Netlify env vars (+ `.env.local` for local dev) |
| `RESEND_API_KEY` | Transactional email (RSVP/inquiry notifications) — see "[Optional integrations: analytics + email](#optional-integrations-analytics--email)" | [resend.com](https://resend.com) | Netlify env vars |
| `OPENAI_API_KEY` | AI Image, AI Custom CSS, AI Avatar chat + voice — see "[AI Image](#ai-image-optional-owner-only)" | [platform.openai.com](https://platform.openai.com) | Netlify env vars **and** Supabase Edge Function secret (AI Image's Edge Function reads it separately) |
| `SHOTSTACK_API_KEY`, `SHOTSTACK_ENV` | Slideshow Video rendering — see "[Slideshow Video](#slideshow-video-optional)" | [dashboard.shotstack.io/register](https://dashboard.shotstack.io/register) | Supabase Edge Function secret only |
| `HEYGEN_API_KEY` | AI Timeline Movie (AI-narrated highlight video) — see "[AI Timeline Movie](#ai-timeline-movie-optional)" | [app.heygen.com](https://app.heygen.com), API key at [developers.heygen.com/docs/api-key](https://developers.heygen.com/docs/api-key) | **Both** Netlify env vars (avatar/voice picker) **and** Supabase Edge Function secret (the two render functions) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ONE_TIME`, `STRIPE_PRICE_SUBSCRIPTION` | Wizard checkout (one payment option) | [dashboard.stripe.com](https://dashboard.stripe.com) | Netlify env vars |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_SUBSCRIPTION`, `RAZORPAY_AMOUNT_ONE_TIME` | Wizard checkout (alternative to Stripe) | [dashboard.razorpay.com](https://dashboard.razorpay.com) | Netlify env vars |
| `GODADDY_API_KEY`, `GODADDY_API_SECRET`, `GODADDY_API_ENV` | Domain Search tool — see "[Domain Search](#domain-search-optional)" | [developer.godaddy.com](https://developer.godaddy.com) | Netlify env vars |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push (guest reminders, admin notifications) | Generated locally (`npx web-push generate-vapid-keys`), not a signup | **Both** Netlify env vars **and** Supabase Edge Function secret (the push-sending functions) |
| `CRON_SECRET` | Authenticates pg_cron's daily requests to the admin-notifications route | Any random string you generate yourself | Netlify env vars (+ the same value referenced in the `pg_cron` job) |
| `NEXT_PUBLIC_CLARITY_PROJECT_ID` | Microsoft Clarity heatmaps/session recordings | [clarity.microsoft.com](https://clarity.microsoft.com) | Netlify env vars |
| `NEXT_PUBLIC_GOOGLE_PHOTOS_CLIENT_ID` | "Google Photos" import buttons (Photos Picker API). OAuth **Web** client id; add your site's origins under Authorized JavaScript origins, enable the *Photos Picker API* | [console.cloud.google.com](https://console.cloud.google.com) → APIs & Services → Credentials | Netlify env vars |
| `NEXT_PUBLIC_GOOGLE_PICKER_API_KEY`, `NEXT_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER` | "Google Drive" import buttons — reuse the Google Photos client id above, plus: enable the *Google Picker API* and *Google Drive API*, create an **API key** restricted to the Picker API and to your site's HTTP referrers, and copy the **project number** (Cloud console home → Project info). Uses the non-sensitive `drive.file` scope (only files the person picks), so no Google app verification is needed. Drive returns original files, so photos keep their date and location for Timeline/Gallery pre-fill. All three values are public by design | Same Google Cloud project | Netlify env vars |

A per-event CCAvenue merchant id/access code (a third payment option
alongside Stripe/Razorpay) is configured per-event through
`/admin/payment-settings`, not a global env var — see that page and
`lib/ccavenue.ts`.

## Deployment

Deploys to **Netlify** via `@netlify/plugin-nextjs` (see `netlify.toml`).
Set the same three Supabase env vars from `.env.example` in Netlify's
site settings (Site configuration → Environment variables), then trigger
a new deploy.

## Mobile app

The entire site — guest experience and the full `/admin` dashboard — is
also installable/shippable as a mobile app, without a separate codebase
to maintain. Two layers, both wrapping the same live deployed site
rather than reimplementing anything:

1. **PWA (works right now, no build tools needed).** `app/manifest.ts`
   + `app/icon-192.png/route.tsx` + `app/icon-512.png/route.tsx` +
   `public/sw.js` (registered from `features/pwa/service-worker-register.tsx`)
   make the site a real installable Progressive Web App. Open the live
   site on a phone and:
   - **Android/Chrome**: menu → "Install app" (or the install icon in
     the address bar).
   - **iOS/Safari**: Share sheet → "Add to Home Screen".

   Either way you get a standalone app icon and window (no browser
   address bar), reading live from the real site every time. The
   service worker is deliberately non-caching (see its own doc
   comment) — this is "installable," not "offline-first," since almost
   nothing here (Server Actions, live Supabase data, auth cookies) is
   safe to cache blindly.

2. **Native iOS/Android app shells (Capacitor).** `capacitor.config.ts`
   points a native WebView at the same production URL (`server.url`,
   "remote mode" — the standard Capacitor pattern for a server-rendered
   app like this one, since a static `next export` can't carry Server
   Actions/auth/live data). The `ios/` and `android/` folders are real,
   committed native projects — every feature works exactly as it does
   on the web, because it *is* the web app, just inside a native shell
   instead of a browser tab.

   To build and run one yourself:

   ```bash
   npm install
   npx cap sync            # or: npm run cap:sync
   npm run cap:open:ios      # opens ios/App/App.xcodeproj in Xcode (macOS + Xcode required)
   npm run cap:open:android  # opens android/ in Android Studio
   ```

   From there it's a normal Xcode/Android Studio project — hit Run to
   launch it in a simulator/emulator or on a connected device. No
   CocoaPods needed (this Capacitor version uses Swift Package Manager;
   Xcode resolves `ios/App/CapApp-SPM` automatically on first open).

   Two known cosmetic leftovers from scaffolding worth a one-time
   cleanup on your own machine (harmless, but tidy them up if you like):
   `rm -rf android/app/src/main/java/com/getcapacitor android/app/src/androidTest/java/com/getcapacitor android/app/src/test/java/com/getcapacitor`
   — unused default-template files the CLI couldn't overwrite in the
   sandbox this was built in.

   Publishing to the App Store / Play Store from here is the normal
   native flow (Xcode Organizer → Distribute App; Android Studio →
   Generate Signed Bundle) — out of scope for this doc, but nothing
   about the setup above blocks it.

## Status

All 6 phases from CLAUDE.md are implemented, plus a full admin content
management layer on top:

- **Phase 1** — project setup, theme, layout, navigation, hero, footer.
- **Phase 2** — Countdown, Invitation, Event Details, Gallery, Timeline,
  RSVP-teaser sections, all with scroll-in animations.
- **Phase 3** — Supabase schema, unique per-guest invite tokens, the
  `/invite/[token]` guest page with automatic identification + visit
  tracking, and a full RSVP form wired to a Server Action.
- **Phase 4** — guest photo/video/audio uploads, guestbook, and the
  public Memory Wall. See "Where guests upload" below.
- **Phase 5** — admin dashboard: overview + analytics, invitee
  management (create/edit/delete, CSV import, WhatsApp send), memory
  moderation, and event-day check-in.
- **Content management** — Event Settings, Gallery, and Timeline are now
  all admin-editable and pulled live from Supabase (no more hardcoded
  content files for these). See "Admin content management" below.
- **Public/platform pages** — a generic `/events/[slug]` page for any
  event, a public `/events` directory (opt-in via visibility), and a
  `/platform` marketing page for the platform itself. See "Platform-level
  pages" below.
- **Templates, GDPR, referrals & admin tools** — a config-driven template
  registry with 5 themes, an occasion-date field, admin media download,
  a shareable invitation-image generator, guest consent capture, a
  referral-link program, and a Contact Us inbox. See "Templates" and
  "Round 3 additions" below.

Mobile responsiveness has been reviewed across every section (touch
target sizing, stacked layouts on narrow viewports, no horizontal
overflow).

### Admin content management

Everything that used to be hardcoded in source files is now editable
from `/admin` and reflected on the public site within about a minute
(the homepage revalidates every 60s):

- **Event Settings** (`/admin/event-settings`) — Hosted For (honoree
  name), Hosted By, Occasion (e.g. "75th Birthday Celebration"),
  Tagline (the poetic subtitle, e.g. "75 Years of Love"), start/end
  date & time, venue name/address, Google Maps directions + embed URLs,
  parking info, dress code, **visibility** (Public/Private), and a short
  description used on the public directory card. These drive the Hero,
  Countdown, Invitation, and Event Details sections everywhere on the
  public site, plus the personalized invite pages.
- **Gallery** (`/admin/gallery`) — upload photos straight from the
  browser (compressed client-side, same signed-upload pipeline as guest
  uploads) into one of the six categories (Childhood, Wedding, Family,
  Friends, Travel, Grandchildren). Shows up immediately in the public
  Gallery section's category filters.
- **Timeline** (`/admin/timeline`) — add/remove/reorder life-story
  milestones (period, title, description) with up/down arrows. The
  public Timeline section only renders once at least one milestone
  exists.

This is separate from guest-submitted content: the **Memories** page
still moderates what guests upload via their invite links (Memory
Wall), while **Gallery** and **Timeline** are strictly admin-curated —
guests never see an edit control for either.

### Platform-level pages

Alongside any individual event's site, there are three pages that sit
above the event level:

- **`/`** — the site's primary event (whichever event has slug
  `EVENT_SLUG` in `lib/constants.ts`; currently the Mahesh J. Shah
  birthday). Unchanged behavior from before.
- **`/events/[slug]`** — the same Hero-through-Memory-Wall experience as
  `/`, but for *any* event by its slug. This is what makes the platform
  genuinely multi-event: every event gets its own shareable URL. Works
  for both public and private events — `visibility` only controls the
  directory listing below, not whether the link itself works (same
  trust model as a per-guest invite link).
- **`/events`** — a public directory listing every event with
  `visibility = "public"`, as cards with a cover photo (first uploaded
  gallery photo), category badge, date, and venue. Private events never
  appear here. Toggle an event's visibility from its Event Settings page.
- **`/platform`** — a marketing page for Celebration Memories itself
  (distinct from any one event), aimed at someone who wants to build
  their own event site. Lists what's live today and what's on the
  roadmap (color themes/templates, AI-assisted design), with a WhatsApp
  CTA to Krushna Web Works. Linked from the footer on every page.

### Templates

Every event picks a visual template from `/admin/templates` — the
registry lives entirely in `lib/template-catalog.ts` (metadata: name,
description, category, free/premium + price, thumbnail) and
`lib/templates.ts` (pairs each slug with its dynamically-imported
component). Nothing hardcodes a template list or switches on slug with
if/else — every surface reads from these two files, so adding template
#6 only means: a new `/templates/<Name>/{index.tsx,theme.ts}` folder, one
new entry in `TEMPLATE_CATALOG`, one new line in the `COMPONENTS` map.

All 5 shipped templates (Royal Gold, Floral Pastel, Minimal White, Kids
Cartoon, Neon Party) render the *exact same* Hero → Memory Wall section
stack (`features/event-landing/event-sections.tsx`) — only colour
palette, font pairing, and a named "animation personality" differ,
applied by overriding the same CSS custom properties
`app/globals.css` declares (see
`templates/shared/template-theme-wrapper.tsx`). No section component
knows templates exist. Kids Cartoon and Neon Party are marked premium
with a price (₹499 / ₹599) as pricing metadata only — no checkout is
wired up yet (see the Business & Growth guide for the recommended
Razorpay path).

### Round 3 additions

- **Occasion Date** — Event Settings now has an optional "Actual
  Occasion Date" separate from the celebration's start/end time (e.g. a
  real birthdate that differs from the party date). Shown on the public
  site as an extra detail card when set.
- **Admin media download** — `/admin/memories` has a "Download All
  Media (.zip)" button (`/api/admin/media-export`) that bundles every
  photo/video/audio upload for backup. In-memory zip — fine at family-
  event scale, flagged in `docs/risk-analysis.md` as needing a
  background-job rewrite at real volume.
- **Shareable invitation image** — `/admin/share-image` composes a
  downloadable PNG invitation card (Canvas-based, optionally using an
  uploaded photo as background), with a Share button that uses the Web
  Share API on mobile (falls back to opening WhatsApp with just the
  text+link, since browsers can't attach a file into a WhatsApp message
  programmatically).
- **GDPR-style consent** — RSVP and Guest Book both require a consent
  checkbox before submitting, timestamped as `consent_at` on the row. A
  `/privacy` page explains what's collected and why, linked from every
  footer.
- **Referrals** — `/admin/referrals` generates shareable
  `/platform?ref=<code>` links, tracks visits automatically, and lets
  the admin manually log conversions + reward amounts with a
  pending/paid toggle. Deliberately no automated payout — see the
  Business & Growth guide for why a manual step is the right call here.
- **Contact Us** — a public `/contact` form (name/email/message) writes
  to an `inquiries` table; `/admin/inquiries` lists and marks them read.
- **How-to guides** — `/admin/help` (every admin feature, including how
  to send a guest's unique invite link) and `/guide` (what a visitor can
  do), both linked from their respective navigation.
- **Support / Contribute** — a link on `/platform` (`SUPPORT.url` in
  `lib/constants.ts`) currently opens WhatsApp; swap it for a UPI or
  Razorpay Payment Link once one exists (steps in the Business & Growth
  guide).
- **`docs/risk-analysis.md`** — where the platform breaks first as
  traffic/media volume grow, and the concrete safeguard for each.
- **`docs/business-growth-guide.md`** — Razorpay account setup, India/
  foreign pricing recommendations, a "build free, pay to publish" gating
  pattern for monetization, GoDaddy→Netlify custom domain steps, and
  positioning advice for standing out as a real product rather than "an
  AI demo."

### Sharing media to Instagram/Facebook/X/etc

There's no web API any of those platforms expose for posting content
directly from a website — that's a platform limitation, not something
this app can route around. What actually works, and what's built:

- **Every uploaded photo is normalized to JPEG**, including iPhone HEIC
  photos (converted client-side via `heic2any` before the existing
  resize/compress step in `lib/image-compression.ts`). Chrome, Firefox,
  and most social upload flows can't reliably handle raw HEIC — this was
  silently producing photos guests could see on their own iPhone but
  nowhere else. Now everything that lands in Storage is a normal JPEG.
- **Download + Share buttons** on every Memory Wall and Gallery photo/
  video (`components/media/media-share-buttons.tsx`). Download fetches
  the file and forces a save (works even though the file lives on a
  different domain in Supabase Storage). Share uses the Web Share API
  with the actual file attached — on a phone, that opens the native OS
  share sheet, the same one Instagram/Facebook/WhatsApp/etc register
  into, so a guest can often post straight from there. Desktop browsers
  mostly don't support sharing files this way, so Share falls back to
  Download there.
- **Rich link previews** — `/` and `/events/[slug]` now generate real
  Open Graph + Twitter Card metadata per event (`lib/event-metadata.ts`),
  using the event's first gallery photo as the preview image. Pasting
  the event link into Facebook, X, WhatsApp, or iMessage now shows an
  actual photo and the honoree's name instead of a generic card.

Not solved, and not solvable from a website: HEVC-encoded `.mov` videos
from iPhone can still have inconsistent playback in some browsers before
a guest downloads them — once downloaded, native apps (including
Instagram's own uploader) handle that format fine, so it's a viewing
quirk on this site, not a sharing blocker.

### Where guests upload — and how easy it is

Every guest reaches uploads through their own personal invite link —
`/invite/<token>` — the same page as their RSVP. No account, no app
download, no separate link to find. Scrolling past the RSVP form, guests
hit two sections:

- **Share Your Memories** — a three-tab picker (Photos / Video / Audio).
  Tapping a tab shows one big dashed drop-zone button ("Tap to choose
  photos/a video/an audio file"); for video and audio there's also a
  "Record instead" toggle that opens the camera/mic right in the browser
  (no extra app). Each picked or recorded file gets a queue row with an
  optional caption field, then one "Upload All" button sends everything.
- **Guest Book** — name, a message, optional country, optional single
  photo — a plain form, no upload complexity.

Technically: photos are compressed client-side (resized + re-encoded to
JPEG) before upload to keep the request small on mobile data; every file
then goes straight from the guest's browser to Supabase Storage via a
short-lived signed URL (nothing large ever passes through a server
function, which matters on Netlify's payload limits). Every upload sits
in a moderation queue (`approved = false`) until an admin approves it on
`/admin/memories` — nothing a guest submits appears publicly on its own.

### Shared sign-in (`/login`)

There's one sign-in page for all three account types this app has —
admin (event hosts + Krushna Web Works), business (marketplace
vendors), and forms (Custom Form Builder owners): **`/login`**
(`features/auth/unified-login-form.tsx`). The old per-product URLs
(`/admin/login`, `/business/login`, `/forms/login`) still work — each
is now a thin redirect to `/login`, forwarding along any query string
— so existing bookmarks and links don't break.

A single email can, in principle, have a row in more than one of
`admins` / `business_accounts` / `form_owners`. Rather than showing a
"which dashboard?" picker after sign-in, `/login` resolves the
destination by a fixed priority — **admin first (broadest access),
then business, then forms (narrowest)** — via
`features/auth/actions.ts`'s `resolveLoginDestinationAction()`. This
runs once right after a successful sign-in (password or Google), and
again on page load if you land on `/login` already signed in (e.g. the
Google OAuth round-trip, or just revisiting the page with an active
session) — either way you're routed straight to your dashboard with no
extra click. An account that isn't set up under any of the three
tables sees an inline message pointing at the relevant signup flow
instead of a dead end.

All three signup forms (host registration, vendor/`/business/signup`,
and form-owner) check whether `signUp()` actually returned a session
before claiming success — this project has email confirmation ON, so
it normally doesn't, and each form shows an honest "Check your email,
then come back and sign in" card instead of a premature "You're in!"
that would just bounce back to `/login` with no session.

⚠️ Every confirmation email's `emailRedirectTo` points at
**`/auth/callback?next=...`**, never straight at `/login` — clicking
the link has to actually exchange Supabase's PKCE `code` for a real
session (`/auth/callback`'s `exchangeCodeForSession`) before
redirecting into `/login?verified=1`. Pointing it directly at `/login`
left that `code` unexchanged and unhandled, and since `/login` is a
newer path, it likely isn't (yet) in Supabase's **Authentication → URL
Configuration → Redirect URLs** allow-list — an unlisted redirect
target makes Supabase silently fall back to the project's Site URL
instead of erroring, which showed up as confirmation links landing on
the bare homepage with a dead `?code=...` and no "verified" message.
The homepage (`app/page.tsx`) now has a safety-net redirect for a
stray `?code=` as a second line of defense, but the real fix is using
`/auth/callback` as the redirect target. If you add new
`emailRedirectTo`/OAuth `redirectTo` destinations in the future, make
sure `https://everymoment.in/auth/callback` (and your other domain(s))
are in that Redirect URLs list in the Supabase dashboard.

The public navbar (`components/layout/navbar.tsx`, wherever it's
rendered with `showLogin`) reflects this same shared session — signed
out shows the usual "Login" link, signed in shows "Hi {email}" (linking
to whichever dashboard `resolveLoginDestinationAction()` resolves for
that account) plus "Logout". This is client-side and session-driven
(`features/auth/navbar-auth-status.tsx`, `supabase.auth.getUser()` +
`onAuthStateChange`) rather than a prop threaded down from a Server
Component, since the navbar renders on public marketing pages that
have no per-request admin/business/form-owner lookup of their own.

### Admin access

The dashboard lives at `/admin` and is protected by Supabase Auth plus
an `admins` allowlist table — being signed in isn't enough on its own,
the account must also have a row in `admins`. To create your first admin:

1. In the Supabase dashboard: **Authentication → Users → Add user** —
   create yourself an account with an email + password.
2. Run this in the SQL Editor (swap in your email):
   ```sql
   insert into admins (id, email, name)
   select id, email, 'Your Name' from auth.users where email = 'you@example.com';
   ```
3. Sign in at `/login` (or the legacy `/admin/login`, which redirects there).

From there: **Overview** (RSVP breakdown, upload counts, most active
guests), **Event Settings**, **Invitees** (create/edit/delete, CSV
import with `name,phone,email,relationship` columns, copy invite link,
one-tap WhatsApp send), **Gallery**, **Timeline**, **Memories**
(approve/feature/delete guest uploads — defaults to showing only what's
pending review), **Check-In** (search + tap to check a guest in on
event day).

Recommended: Supabase's "Leaked Password Protection" is off by default
on new projects. Turn it on under Authentication → Policies / Auth
settings in the dashboard — it checks new passwords against known
breach lists at no extra cost.

### Admin roles: owner vs. client

Every row in `admins` has a `role` of either `owner` or `client`. This
lets Krushna Web Works hand an event host their own admin login without
exposing agency-only surfaces (guest list/phone numbers, referral
payouts, contact inquiries, event-day check-in, bulk media export).

| | `owner` (you) | `client` (the event host) |
|---|---|---|
| Overview | ✅ | ✅ |
| Event Settings | ✅ | ✅ |
| Templates | ✅ | ✅ |
| Gallery | ✅ | ✅ |
| Timeline | ✅ | ✅ |
| Memories (moderation) | ✅ | ✅ |
| Invitees, Check-In, Referrals, Inquiries, Share Image, media export | ✅ | ❌ (redirected to `/admin`) |

There are two ways to create a client account for a host:

**Self-registration (recommended)** — generate a per-event link from
**`/admin/events`**: the "Create Login" link on any event's row (shown
whenever that event has no client login yet) is
`/admin/register?event=<eventId>`. They fill in their name, email, and
a password, and Supabase emails them a verification link. Nothing
happens until they click it: a database trigger
(`handle_new_confirmed_admin`, fired by the `on_auth_user_email_confirmed`
trigger) only creates their `admins` row — always with `role =
'client'` — the moment `auth.users.email_confirmed_at` gets set, and it
reads the event id straight out of `raw_user_meta_data->>'draft_event_id'`,
which the register page sets from the `?event=` param. An unverified
signup has a Supabase Auth account but no `admins` row, so
`/login` just bounces them back with no dashboard access.

⚠️ **`handle_new_confirmed_admin` only fires when `draft_event_id` is
present** in the confirming user's metadata (migration
`0052_admin_trigger_host_signups_only.sql`) — it used to fire for
*every* confirmed signup on this project, including Marketplace vendor
and Build RSVP / Form signups, which never set `draft_event_id` since
they aren't creating a host account at all. That left them with a
stray `admins` row (`role: 'client'`, `event_id: null`) that went
unnoticed for a long time because each product had its own login page
checking only its own table — but once `/login`'s
`resolveLoginDestinationAction()` started checking `admins` first (see
"Shared sign-in" above), that stray row won the priority check every
time, sending vendors/form-owners to `/admin`, which then bounced them
to `/start` (a client-role admin with no event). Only the two
password-based host-signup flows (`/admin/register`, the `/start`
wizard's account step) ever set `draft_event_id`, so they're
unaffected. Google-OAuth host signups can't set custom `signUp()`
metadata either — `app/auth/callback/route.ts`'s `link_event_id`
branch now creates the `admins` row itself instead of relying on this
trigger having already done it.

⚠️ **`/admin/register` with no `?event=` param refuses to show the
signup form at all** — this used to be silently allowed, and it was a
real security bug: a client-role admin with no event assigned fell
back to the single production event in `resolveAdminEvent()`
(`lib/admin-event.ts`), so *anyone* who found the bare `/admin/register`
URL and verified an email got full edit access to the live client's
real Gallery/Timeline/Settings/etc. Both sides are fixed now — the
register page requires a valid event id, and `resolveAdminEvent()` no
longer has a flagship fallback for client-role admins under any
circumstance. Always generate registration links from a specific
event's "Create Login" link, never share the bare `/admin/register` URL.

⚠️ This depends on Supabase's **Confirm email** setting being ON
(Authentication → Providers → Email in the Supabase dashboard — it's
the default for new projects, but worth double-checking). If it's off,
signups get a session immediately without verifying anything, and the
trigger fires right away.

**Manual (SQL)** — for pre-approving a specific person, or creating
another owner account. Always set `event_id` for a client row — a
`null` event_id now means that account can see no event at all, not
"the active event":

1. **Authentication → Users → Add user** in Supabase.
2. In the SQL Editor:
   ```sql
   insert into admins (id, email, name, role, event_id)
   select id, email, 'Host Name', 'client', '<event-uuid-here>'
   from auth.users where email = 'host@example.com';
   ```

Either way, once they're in: send them the `/admin/login` URL. Their
sidebar will only show the allowed pages, and a "Host access" badge
appears in the dashboard header so it's clear which mode they're in.

The allow-list itself lives in `lib/admin-roles.ts` (`CLIENT_ALLOWED_PATHS`)
if you ever want to open up or restrict a different page. Enforcement is
three layers deep on purpose — nav visibility, a redirect guard on each
restricted page, and a `requireOwner()` check inside every owner-only
Server Action/route — so a client account can't reach restricted data
even by guessing a URL or replaying a form submission.

### Narrower roles: organizer and session_organizer

Two more `admins.role` values exist for delegating a slice of one event
without handing out full `client` access:

- **`organizer`** (added this round) — real management access (create/
  edit/delete, not read-only) over exactly four areas of one event:
  Invitees, Gallery, Timeline, and Check-In. No Event Settings, no
  billing, no AI tools, no Memories moderation, and an organizer can't
  manage other organizers. This is the role to use for "I want someone
  to independently run guest list + photos + the day's check-in, but
  nothing else about my event." Managed from **`/admin/organizers`**
  (owner or the event's own client can add/remove one; the same two
  invite mechanisms as everywhere else — emailed invite link, or set a
  password yourself). Enforcement mirrors the `client` role's three
  layers, plus a fourth: every Server Action in the four allowed areas
  calls `requireAdminForOrganizerArea(eventId, area)`
  (`services/admin-auth.ts`) instead of the generic
  `requireAdminForEvent`, so organizer access can never silently widen
  just because a new feature happens to reuse an existing action.
- **`session_organizer`** (#63) — much narrower still: read-only access
  to one or more specific Event Day sessions' attendee list and
  payments (`/admin/my-sessions`), managed from
  `/admin/session-organizers`. Predates `organizer` and solves a
  different problem (per-session volunteers on event day, not ongoing
  event management). One exception to "read-only" (#106, see "Workshop
  sessions" below): a session_organizer can submit — but not
  approve — their own assigned session's payment settings.

Both roles' allow-lists live in `lib/admin-roles.ts`
(`ORGANIZER_ALLOWED_PATHS` / `SESSION_ORGANIZER_ALLOWED_PATHS`), and
both get redirected away from every other admin page via
`shouldRedirectOrganizerAway` / `shouldRedirectSessionOrganizerAway` —
nav-hiding alone doesn't stop someone from typing a restricted URL
directly, so every sensitive page carries its own redirect guard too.

### Workshop sessions: per-session share links, self-serve payments, check-in, and the attendee table

Extends the Event Day session system (#63) for events with multiple
independently-run sessions (e.g. a multi-track workshop) — the full
#106 build, Phase 1 through 7:

- **Per-session share link.** Each schedule item that requires
  registration can have its own guest-facing link,
  `/session/[shareToken]`, independent of the event's full
  `/event-day/[token]` link — generate/copy it from the "Registration
  & Pricing" panel on `/admin/event-day` (host), or from
  `/admin/my-sessions` (the session organizer themselves, self-serve).
  A guest opening it enters name + phone (checked against the same
  invitee list as everywhere else — this never creates a new invitee),
  then sees just that one session's details and a Register/Pay button
  — the exact same registration + payment flow Event Day already used
  (`initiateSessionRegistrationAction`), just reached through a
  narrower link. Regenerating a link (invalidating the old one) stays
  host-only, to avoid an organizer silently breaking a link they've
  already shared.
- **Session organizer self-serve payment settings.** A
  session_organizer can now submit their own assigned session's
  payment method (bank/UPI, Stripe, Razorpay, or CCAvenue) from
  `/admin/my-sessions` → "My Payment Settings" — the same form and
  owner-approval workflow clients already use
  (`/admin/payment-settings-request`), just re-scoped: a new
  `requireSessionOrganizerForSession()` check
  (`services/admin-auth.ts`) re-verifies the assignment against
  `session_organizer_assignments` server-side before allowing the
  submission, rather than widening the general `requireAdminForEvent`
  gate that rejects this role everywhere else.
- **Linked custom form.** A session can optionally be linked to a form
  built with the standalone Custom Form Builder (`/forms/new`) for
  extra registration questions beyond name/phone — paste the form's
  public link/slug into "Extra questions" on the session's pricing
  panel. Guests on the session's share page see a link to it after
  registering. This deliberately reuses the existing, more powerful
  form system rather than a second, lighter field mechanism. Submitting
  the linked form while already registered attaches the answers back to
  that registration (`custom_form_responses.session_registration_id`,
  passed through as `?regId=` on the form link) so they show up
  attributed to the right guest in the attendee table below — the vast
  majority of Custom Form Builder forms have no event relationship at
  all, so this column stays null for everything except this one flow.
- **QR / manual check-in.** Every registration gets its own short
  check-in code (`session_registrations.qr_token`, an 8-character code
  in the same easy-to-read alphabet as invite tokens) the moment it's
  created — shown to the guest as a QR image plus the plain code,
  right on the session's share page or Event Day page once they're
  registered. At the door, whoever has check-in access for that
  session (owner, the event's client, or that session's own
  organizer — `requireCheckInAccessForSession()`) can scan it with
  their camera (the browser's native `BarcodeDetector` API — Chrome/
  Edge/Android; falls back gracefully where unsupported), type the
  code in by hand, or just tap "Mark Attended" next to the guest's
  name — all three call the same idempotent
  `checkInRegistration()`, so a double-scan is a harmless no-op. QR
  rendering is entirely client-side via `davidshimjs/qrcode.js` loaded
  from cdnjs (the same `next/script` CDN pattern already used for
  Microsoft Clarity) — no new npm dependency, no data sent anywhere
  beyond the guest's own browser.
- **Attendee table.** `/admin/session-attendees` (host, every session
  in the event) and `/admin/my-sessions` (a session organizer, their
  own assigned session) both render the same
  `SessionAttendeeTable` — registration, payment status, attendance,
  and any linked-form answers as extra columns, with one-click CSV
  export (built entirely client-side from data already on the page,
  nothing round-trips to a server for the export itself).
- **Session picker on the standalone RSVP.** If an event has any
  session requiring registration, a guest who RSVPs "coming" — on
  their personal `/invite/[token]` link or the public
  `/events/[slug]/rsvp` page — automatically sees an optional "Join A
  Session" step right after submitting (`WorkshopSessionPicker`,
  reusing `SessionRegisterButton` unchanged), no separate session link
  needed.

See `/admin/help`'s "Workshop Sessions" section for the full step-by-step
walkthrough aimed at the person actually running an event through this.

### Managing every client's event as the owner

Every admin page (Overview, Event Settings, Gallery, Timeline, Memories,
Templates, AI Image, Slideshow, Share Image, Domain Search, Invitees,
Check-In) resolves which event to show via `resolveAdminEvent()` in
`lib/admin-event.ts`, not a hardcoded event. What that resolves to:

- A **client** admin always sees their own event (`admins.event_id`) —
  never anything else, regardless of anything below.
- The **owner** sees whichever event they've most recently picked from
  **`/admin/events`** — a directory of every live client event. Hitting
  "Manage" on a row sets a cookie (`lib/admin-active-event.ts`) and
  drops you into that event's Overview page; every other admin page now
  applies to it too, until you hit "Exit to All Events" in the banner
  that appears at the top of the dashboard while this is active.
- With no selection made (or after exiting), the owner falls back to
  the original flagship event, same as before this existed.

**"New Event"** on `/admin/events` creates a brand-new event directly
(status `active`, no wizard/payment step — you're vouching for this
client yourself) with the same placeholder content the `/start` wizard
uses, and immediately switches you into managing it on Event Settings.
This only creates the event row — creating an actual login for that
client is the separate step described above: the "Create Login" link
on that event's row in the table (or the manual SQL method).

**Section order/visibility per event** (the "just show Header,
Invitation, and RSVP" kind of request) was already possible before this
— it doesn't need a separate builder. Open Event Settings for any event
(your own, or any client's via the flow above) and use the drag-and-drop
list there (`features/admin/event-settings/section-order-manager.tsx`,
backed by `events.section_config`): drag to reorder, tap the eye icon to
hide a section. Hero always shows first and can't be hidden or reordered
— everything else (Countdown, Invitation, Event Details, Gallery,
Timeline, RSVP, Wish Message, Memory Wall) can be hidden or reordered
freely, independently per event.

### WhatsApp invites: custom message + bulk sending

**Custom message wording** — Event Settings has a "WhatsApp Invite
Message" field. Leave it blank for the default wording, or write your
own using `{{name}}`, `{{link}}`, `{{hostedBy}}`, `{{honoreeName}}`
placeholders (a live preview shows exactly what a guest will see).

**Bulk sending** — WhatsApp's `wa.me` links only support one contact at
a time; there's no way to fire a true one-tap "send to everyone" without
the paid WhatsApp Business API and Meta template approval (see the
Business & Growth guide for that path if volume ever justifies it). The
Invitees page's **Bulk Send** button opens a queue instead: it lists
guests with a phone number who haven't been sent an invite yet, and each
tap opens WhatsApp pre-filled for that guest, marks them sent, and
advances to the next — quick tapping-through rather than true
automation. There's also a **Copy all links as text** option for admins
who'd rather paste into their own broadcast list. A "Not sent / Sent"
column tracks who's been reached from the dashboard (best-effort — it
records when the admin opened WhatsApp, not a delivery receipt).

### Public RSVP (no personal invite link)

By default, RSVP only works through a guest's personal `/invite/[token]`
link. If collecting phone/email for every guest ahead of time isn't
practical, turn on **Public RSVP Link** in Event Settings — this opens
`/events/[slug]/rsvp`, a self-service form anyone with the link can use.
Guests are matched to an invitee record by phone number (digits-only,
so formatting doesn't matter), so returning to the same page with the
same number lets them edit their RSVP instead of creating a duplicate.

Trade-offs versus personal links, worth knowing before turning it on:
no per-guest open/visit tracking (there's nothing to track before they
show up), and a mistyped phone number could in theory edit someone
else's response. It's a reasonable default for informal or large-list
events; personal links remain the more precise option and both can be
used side by side — invitees created through either path show up
together on `/admin/invitees`.

### Optional integrations: analytics + email

**Microsoft Clarity** (heatmaps + session recordings — see where visitors
hesitate or give up) — create a free project at clarity.microsoft.com,
copy its project ID, and set `NEXT_PUBLIC_CLARITY_PROJECT_ID` in your
env. Leave it blank to skip; the site works identically either way.
Clarity loads only after a visitor accepts it (`features/analytics/cookie-consent.tsx`),
and never on dashboards.

There's also a self-hosted, no-account-needed **Visitor Funnel** on the
admin Overview page — page views → engaged with the RSVP form →
submitted, plus a completion rate. It's a numbers-only view (nothing
visual); Clarity is what shows the *why* behind a drop-off, this just
shows *how many*. It works from day one without any setup, tracked via
`activity_logs` (see services/tracking.ts).

**Resend** (transactional email — admin notification on new Contact Us
inquiries, RSVP confirmation to guests who provide an email) — create a
free account at resend.com, get an API key, and set:
```
RESEND_API_KEY=...
RESEND_FROM_EMAIL=Celebration Memories <notifications@yourdomain.com>
ADMIN_NOTIFICATION_EMAIL=you@example.com
```
Landing in the inbox instead of spam is mostly about **domain
verification** (SPF/DKIM/DMARC), not the provider — Resend's dashboard
walks you through adding those DNS records for your own domain. Their
shared `onboarding@resend.dev` sender works for testing but is more
likely to get filtered; verify your own domain before relying on this
for real guest-facing email. Leave `RESEND_API_KEY` unset to skip
sending email entirely — inquiries still land on `/admin/inquiries`
either way.

### AI Image (optional, owner-only)

`/admin/ai-image` generates an image from a text description using
OpenAI's image API — for a link preview image, a gallery photo, or just
inspiration for a printed invitation. Available to both owner and
client accounts. Because it costs real money per image and there's no
billing pass-through to clients yet, client-role admins are capped at
`events.ai_image_generation_limit` (default 5) generations per event —
the owner is exempt. Raise or lower it per event with:
```sql
update events set ai_image_generation_limit = 30 where slug = 'your-event-slug';
```

**Don't want to generate one?** The same page has an "Upload Your Own"
tab — pick an existing image (from a designer, from the client, etc.)
and it's uploaded straight to Storage with no OpenAI call, no quota
impact, and no `OPENAI_API_KEY` required. Once uploaded it behaves
identically to a generated image (Download, Use as Link Preview Image,
Add to Gallery). See `createSignedAiImageUpload` in `services/uploads.ts`.

**Getting an API key** (you do this yourself — account creation and
billing setup aren't something Claude can do on your behalf):
1. Go to platform.openai.com and sign up / log in.
2. Add a payment method under **Settings → Billing** — image generation
   is pay-per-use, there's no free tier.
3. Go to **Settings → API Keys → Create new secret key**, copy it
   immediately (it's only shown once).
4. Set `OPENAI_API_KEY` in your env to that key.

Leave it unset and `/admin/ai-image` shows a "not configured" message
instead of erroring — everything else on the site works identically
either way.

**Cost** (mid-2026 pricing, subject to change): roughly $0.02–$0.19 per
image depending on quality/size. Model defaults to `gpt-image-2`;
override with `OPENAI_IMAGE_MODEL` if OpenAI ships something newer.

**How generation actually runs:** OpenAI's image API routinely takes
30–60s+, which is longer than Netlify's synchronous function limit (10s
on the free plan). Rather than run the call inside a Next.js Server
Action or Netlify function, it runs inside a **Supabase Edge Function**
(`supabase/functions/generate-ai-image/index.ts`), which gets a much
longer wall-clock budget (150s on Supabase's free plan, 400s on paid) —
comfortably more than OpenAI needs. The flow is fully synchronous, no
polling:

1. The "Generate Image" button calls `generateAiImageAction` (a Server
   Action), which checks the per-event quota for client-role admins and
   inserts a row into `ai_image_jobs` — nothing else.
2. The browser then calls the Edge Function directly — `POST
   {NEXT_PUBLIC_SUPABASE_URL}/functions/v1/generate-ai-image` with the
   admin's own Supabase session token in the `Authorization: Bearer`
   header (the function has `verify_jwt` enabled, so it rejects anyone
   who isn't a signed-in admin) — and awaits the real response. The Edge
   Function does the OpenAI call, uploads the result to the `gallery`
   Storage bucket, updates the job row to `done`/`error`, and returns
   the final image URL directly in its response body.
3. `handleGenerate` in `features/admin/ai-image/ai-image-generator.tsx`
   shows the result (or the error) the moment that response comes back —
   there's no separate status-polling action anymore.

The Edge Function needs its own `OPENAI_API_KEY` secret set in Supabase
(separate from the Next.js app's environment variable of the same name)
— see **Deploying/updating the Edge Function** below.

**Deploying/updating the Edge Function:** deploy with the Supabase CLI
(`supabase functions deploy generate-ai-image`) or the dashboard. It
needs three secrets available to it at runtime — `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` are auto-injected by Supabase for every Edge
Function, but `OPENAI_API_KEY` is not and must be set explicitly:
**Project Settings → Edge Functions → Secrets** in the Supabase
dashboard, or `supabase secrets set OPENAI_API_KEY=sk-...` via CLI.
Until that secret exists, the function responds with `{"success":
false, "error": "Not configured"}` (HTTP 500) for every request.

**Testing this locally:** because `verify_jwt` is on, a bare `curl`
without a real Supabase session token gets rejected before the handler
even runs (expected — not a bug). The reliable way to test end-to-end is
through the actual `/admin/ai-image` page while signed in, since that's
the only path that has a genuine session token to send. `supabase
functions serve generate-ai-image` (Supabase CLI) can run the function
locally against your linked project if you want to iterate on it
directly without a full redeploy each time.

<details>
<summary>Why not a Netlify Background Function? (earlier design, abandoned)</summary>

An earlier version of this feature used a Netlify Background Function
(`netlify/functions/generate-ai-image-background.mts`, since deleted) —
the browser or Server Action would trigger it, then the browser would
poll a job row every ~2.5s until it reported `done`/`error`. That design
went through several fix attempts (resolving the site origin from
request headers, switching to Netlify's reserved `/.netlify/functions/*`
path, awaiting the trigger fetch, moving the trigger to the browser,
removing `fetch`'s `keepalive` flag after discovering Chrome silently
drops keepalive requests once a shared 64KB budget across all in-flight
keepalive requests on the page — including this site's Microsoft Clarity
beacons — is exceeded) and none of them fixed it.

The function was confirmed correctly deployed and bundled on every
build, and a direct `curl` to its endpoint reliably got a `202`
acceptance from Netlify — but nothing downstream ever happened: the
job row it should have updated never changed, and the Function log page
showed zero entries, not even Netlify's own baseline per-invocation log
line. That combination — accepted invocation, zero execution, zero logs
— pointed to a platform-level issue with that specific Background
Function rather than anything fixable in this codebase, so the whole
trigger-and-poll design was replaced with the synchronous Supabase Edge
Function described above, which sidesteps the problem entirely by
removing the "fire something and hope it runs later" step altogether.

</details>

### Slideshow Video (optional)

`/admin/slideshow` turns your Gallery and Timeline photos into a real
MP4 video — pick photos, set the pace, optionally add background music
and timeline captions, then render. Available to both owner and client
accounts; client-role admins are capped at
`events.slideshow_video_generation_limit` (default 3) renders per
event — the owner is exempt. Raise or lower it per event with:
```sql
update events set slideshow_video_generation_limit = 15 where slug = 'your-event-slug';
```

After the included videos, hosts pay with video tokens (`/admin/video-tokens`,
Cashfree). Prices are in `lib/video-tokens.ts`. Release order for the first
deploy: migration `20261228100000_video_tokens.sql`, then the Edge Functions
`generate-slideshow-video` and `render-video-edit`, then the website.

**How generation actually runs:** this used to render entirely in the
browser via `<canvas>` + `MediaRecorder` (free, but WebM-only,
download-only, no text overlays). It now renders server-side through
[Shotstack](https://shotstack.io), a video-editing API, via two Supabase
Edge Functions:

1. `generate-slideshow-video` — called by the browser once
   `startSlideshowVideoAction` (a Server Action) has created a job row
   and checked the per-event quota. Builds a Shotstack JSON timeline
   from the selected photos (with Ken Burns / slide effects and
   crossfade transitions), optional caption-bar HTML overlays for
   captioned slides, and an optional soundtrack — then submits it to
   Shotstack and records the returned render id.
2. `slideshow-video-status` — polled by the browser every 4 seconds
   after that. Checks Shotstack's render status; once it reports
   `done`, downloads the finished MP4 and re-uploads it into this
   project's own Storage (`gallery` bucket, `slideshow-video/` prefix)
   so the result doesn't depend on Shotstack's own retention, then marks
   the job row done.

Unlike AI Image, this genuinely can't be one synchronous Edge Function
call — Shotstack renders are asynchronous by design (the submit call
returns almost immediately with a render id; the render itself
typically takes anywhere from ~10 seconds to a couple of minutes
depending on length and photo count). Trying to force a render-and-wait
into a single request would eventually hit Supabase's own wall-clock
limit for a long enough slideshow, so this uses the same
submit-then-poll shape as the old (now-removed) Netlify Background
Function design — except this time each poll is a fast, ordinary
request/response to our own Edge Function, not a fire-and-forget trigger
into a black box, so there's no repeat of that debugging saga.

**Getting a Shotstack API key** (you do this yourself):
1. Go to [dashboard.shotstack.io/register](https://dashboard.shotstack.io/register) and sign up — a free
   sandbox/stage key is issued immediately, good enough to test the
   whole flow end-to-end (renders come back watermarked on stage).
2. Find your keys under **API Keys** in the dashboard — there's a
   separate key for the **Stage** (sandbox, watermarked, free) and
   **Production** (`v1`, no watermark, billed per render-minute)
   environments.
3. Set `SHOTSTACK_API_KEY` as an Edge Function secret — **Supabase
   Dashboard → Project Settings → Edge Functions → Secrets**, or
   `supabase secrets set SHOTSTACK_API_KEY=...` via CLI. This is a
   Supabase secret, not a Next.js environment variable — it's read
   directly by the two Edge Functions above, the same way
   `OPENAI_API_KEY` is for AI Image's Edge Function.
4. While testing with a Stage key, also set `SHOTSTACK_ENV=stage` the
   same way (defaults to `v1`/production otherwise — a Stage key against
   the `v1` endpoint, or vice versa, gets rejected with an
   authentication error).

Leave `SHOTSTACK_API_KEY` unset and both Edge Functions return `{"success":
false, "error": "Not configured"}`, which the composer surfaces as a
plain error message — nothing else on the site is affected either way.

**Cost** (2026 pricing, subject to change): Shotstack bills per rendered
video-minute, roughly $0.20–$0.30/minute depending on plan — see
[shotstack.io/pricing](https://shotstack.io/pricing/) for current rates.
A typical slideshow (8 photos × 3s) is well under a minute of output.

**Caption bars:** when "Show captions on Timeline slides" is checked,
each captioned slide gets a translucent bar at the bottom with the
milestone's title and period (or a Gallery photo's own caption),
colored from the event's template (`primaryColor`/`secondaryColor`).
Text is rendered through Shotstack's HTML asset type with the template's
`fontFamily` set in CSS — Shotstack's renderer doesn't have every Google
Font installed, so a template using an unusual display face may fall
back to a default serif/sans rather than matching pixel-for-pixel; the
color and layout still match regardless. This is a known, minor
limitation, not a bug.

**The finished video** is a genuine MP4 (1280×720), so unlike the old
WebM output it can be used directly as the Event Settings **Link Preview
Video** (which requires MP4, ≤20MB) via the composer's "Use as Link
Preview Video" button — no manual conversion step needed anymore.

### AI Timeline Movie (optional)

`/admin/timeline-movie` turns your Timeline into a narrated highlight
video: pick which milestones to include, pick an AI host avatar and
voice, and it renders a real MP4 where the avatar reads each
milestone's title/description aloud with a matching photo (the
milestone's own photo if it has one, otherwise a Gallery photo) behind
them. A separate, distinct feature from Slideshow Video above — that's
music-backed photos with no narration; this is a narrated AI host.
There's also a plain "Upload your own video" tab if you'd rather skip
AI generation entirely and use a video you already have.

Available to both owner and client accounts; client-role admins are
capped at `events.timeline_movie_generation_limit` (default 2) *AI*
renders per event — uploads don't count against this, since they don't
call HeyGen. The owner is exempt. Raise or lower it per event with:
```sql
update events set timeline_movie_generation_limit = 10 where slug = 'your-event-slug';
```

**How generation actually runs:** powered by [HeyGen](https://heygen.com),
an AI avatar video API, via two Supabase Edge Functions — the same
submit-then-poll shape as Slideshow Video/Shotstack above, for the same
reason (HeyGen's `video.generate` is asynchronous; a multi-scene render
typically takes a few minutes):

1. `generate-timeline-movie` — called by the browser once
   `startTimelineMovieAction` (a Server Action) has created a job row
   and checked the per-event quota. Builds one HeyGen "scene" per
   selected milestone (avatar + voice + narration script + background
   photo) and submits it, recording the returned HeyGen video id.
2. `timeline-movie-status` — polled by the browser every 5 seconds
   after that. Checks HeyGen's render status; once it reports
   `completed`, downloads the finished MP4 (HeyGen's URL expires in 7
   days) and re-uploads it into this project's own Storage (`videos`
   bucket, `timeline-movie/` prefix), then marks the job row done.

**Getting a HeyGen API key** (you do this yourself):
1. Go to [app.heygen.com](https://app.heygen.com), create an account,
   and add funds to your API balance (Settings → API → minimum top-up
   is $5; HeyGen's own `test: true` mode renders for free with a
   watermark if you want to verify the integration first — this app
   doesn't currently expose a test-mode toggle in the UI, so ask if you
   want that wired up before spending real credits).
2. Generate an API key under **Settings → API → API token** — see
   [developers.heygen.com/docs/api-key](https://developers.heygen.com/docs/api-key).
   You can't view the key again after leaving the page, so copy it
   somewhere safe immediately.
3. Set `HEYGEN_API_KEY` in **two** places — this feature spans both a
   Next.js Server Component (the avatar/voice picker) and the two Edge
   Functions above, which run in separate environments:
   - **Netlify** (Next.js side): Site settings → Environment variables.
   - **Supabase** (Edge Function side): Project Settings → Edge
     Functions → Secrets, or `supabase secrets set HEYGEN_API_KEY=...`
     via CLI.

Leave `HEYGEN_API_KEY` unset and the composer's AI tab shows a "not
configured" message instead of the avatar/voice picker — the Upload tab
still works regardless, and nothing else on the site is affected.

**Cost** (2026 pricing, subject to change): HeyGen bills per second of
finished video, roughly $0.017–$0.067/second depending on avatar
quality tier (~$1–$4/minute). A typical Timeline Movie (5–10 milestones)
lands around 2–4 minutes of output, so roughly $4–$12 per AI render —
meaningfully more than a Slideshow Video render, hence the lower
default quota (2 vs. 3). See
[HeyGen's API pricing](https://www.g2.com/articles/heygen-api-pricing)
for current rates.

**Scene cap:** capped at 20 selected milestones per render
(`MAX_SCENES` in `generate-timeline-movie`) to keep a single render's
cost and render time bounded.

### Admin Feature Tour

The admin dashboard header has a "Take the Tour" button that plays a
spotlight walkthrough over the nav — one step per feature, pulled from
`lib/admin-tour-steps.ts` and automatically filtered to whatever the
signed-in admin's role can see (owner vs. client, see
`lib/admin-roles.ts`). It auto-plays once for each admin on their first
login (`admins.has_seen_tour`), then only replays when they click the
button again. Adding a new nav item to `NAV` in
`app/admin/(dashboard)/layout.tsx`? Add a matching entry to
`TOUR_STEP_COPY` (keyed by the same `href`) or it's silently skipped in
the tour.

### AI-Generated Custom CSS (optional)

The Custom CSS field in `/admin/event-settings` includes a "Generate
with AI" helper — describe a style change in plain language (e.g. "make
the section headings larger and add more spacing") and OpenAI writes
the CSS, which is appended into the textarea for you to review before
saving. It reuses `OPENAI_API_KEY` (no separate key needed) and runs as
a plain Server Action rather than a Background Function — a short CSS
snippet is fast enough to finish well within Netlify's synchronous
function limit, unlike AI Image above.

Every output — regardless of what the model produces — is passed
through the same `validateCustomCss()` blocklist as hand-typed CSS
(`lib/custom-css.ts`): no `url(...)`, no `@import`, no embedded tags or
scripts. If the model's output fails that check, generation fails with
an error rather than silently saving something unsafe.

Available to both owner and client accounts; client-role admins are
capped at `events.ai_css_generation_limit` (default 20) generations per
event, same pattern as AI Image — the owner is exempt. Raise or lower
it per event with:
```sql
update events set ai_css_generation_limit = 50 where slug = 'your-event-slug';
```

Leave `OPENAI_API_KEY` unset and the section shows a "not configured"
note instead of the generator — hand-typed Custom CSS still works
either way.

### Domain Search (optional)

`/admin/domain-search` lets a client search for a custom domain for
their event (e.g. `mahesh75.com`) and see live availability + pricing
via GoDaddy's API. This platform can't process the purchase itself —
GoDaddy only allows programmatic *purchase* for API Reseller accounts,
a separate approval process requiring a funded balance — so each result
links out to GoDaddy's own checkout instead. Once a client owns a
domain, point its DNS at Netlify (Netlify docs → Custom domains) to use
it for their event.

**Getting an API key:**
1. Go to developer.godaddy.com/keys and sign in with a GoDaddy account.
2. Create a **Production** key/secret pair. Note: GoDaddy currently
   requires the account to have an active domain or prior purchase
   before issuing production keys — if you don't have one yet, create
   an **OTE** (test) key instead, which is free and instant, and set
   `GODADDY_API_ENV=test` (results will be sandbox data, not real).
3. Set:
```
GODADDY_API_KEY=...
GODADDY_API_SECRET=...
```

Leave both unset and `/admin/domain-search` shows a "not configured"
message instead of erroring.

### AI-tool SEO (structured data, /llms.txt, AI crawlers)

Beyond classic search SEO, the site is set up to be readable by AI
answer engines and assistants (ChatGPT, Perplexity, Google AI
Overviews, Claude web search, and similar) rather than only human
search crawlers:

- **schema.org/Event JSON-LD** on every `/events/[slug]` page
  (`lib/structured-data.ts`'s `buildEventJsonLd`, injected via a small
  `<JsonLd>` component) — name, start/end date, venue, organizer, and
  cover image as structured facts, so an assistant summarizing an
  event doesn't have to parse rendered prose to get the date right.
- **schema.org/Organization + WebSite JSON-LD** on the platform
  homepage (`app/page.tsx`) — what EveryMoment is, as structured data.
- **`/llms.txt`** (`app/llms.txt/route.ts`) — a plain-Markdown summary
  of the platform and its key pages, following the emerging
  [llmstxt.org](https://llmstxt.org) convention some AI crawlers look
  for as a curated alternative to crawling raw HTML.
- **`app/robots.ts`** explicitly names the major AI crawlers (GPTBot,
  ChatGPT-User, ClaudeBot, PerplexityBot, Google-Extended, CCBot, and
  others) alongside the existing wildcard rule, with the same
  allow/disallow shape — private token-gated routes (`/invite`,
  `/event-day`, `/games`, `/start`, `/plan`, `/pay`, `/admin`) stay
  disallowed for AI crawlers exactly as they are for search crawlers.

None of this changes what's actually reachable — private/token-gated
pages are just as inaccessible to AI crawlers as to search engines.
It only makes the already-public pages easier to summarize accurately.

### Content still needed before launch

- **Event details** — fill in `/admin/event-settings` (currently shows
  the seeded "Mahesh J. Shah" defaults from `supabase/seed.sql`).
- **Gallery photos** — add them via `/admin/gallery`. Empty categories
  show a "coming soon" state.
- **Timeline** — add milestones via `/admin/timeline`; the section is
  hidden entirely until at least one exists.
- **Admin account** — see "Admin access" above; nobody can reach
  `/admin` until you create one.
- **Invitees** — either add them one at a time from `/admin/invitees`,
  or bulk-import via CSV.
- **Visibility** — new events default to Private (link-only). If you
  want Mahesh's event listed on the public `/events` directory, flip it
  to Public in Event Settings.

### Known limitations

- Video/audio files upload as-is (not compressed client-side) — only
  photos are compressed before upload. Compressing video in-browser
  would need a much heavier tool (ffmpeg.wasm); out of scope for now.
- The per-guest upload cap (40 files) and moderation queue are the main
  abuse safeguards — there's no CAPTCHA or IP-based rate limiting.
- Deleting an invitee cascades to their RSVP/uploads/activity — there's
  a confirm dialog, but no undo.
- The site currently supports one active event at a time (`EVENT_SLUG`
  in `lib/constants.ts`) for the homepage and admin dashboard. Other
  events are reachable at `/events/[slug]` and can be created directly
  in the `events` table, but there's no admin UI yet to create a new
  event or switch which one the dashboard manages.
- Self-serve customer signup + billing now exists — see "Self-Serve
  Onboarding Wizard" below. Not yet built (deliberately deferred — see
  `docs/business-growth-guide.md` for the reasoning): a developer-facing
  template marketplace with paid listings, an AI prompt-based site
  redesigner, and automatic per-client custom-domain routing (see
  "Custom Domains" below for what exists today vs. what that would
  take).
- **TODO:** Supabase auth email templates (e.g. the "Confirm your
  signup" email) are not configurable from code for this hosted
  project — no `config.toml`, and none of the available tooling here
  can reach Supabase's project-level auth config (that's a Dashboard/
  Management-API-only setting, distinct from the Postgres schema).
  Until it's set manually, new admin signups get Supabase's generic
  "Confirm your signup" email instead of the branded one. The branded
  version is ready to paste in — see "Auth email templates (branding)"
  in `supabase/README.md` for the exact copy and Dashboard link.

### Self-Serve Onboarding Wizard

`/start` lets a new host build an event with no account at all — a
draft `events` row authorized by a long random URL token
(`events.draft_token`), the same trust model as a per-guest invite
link. The wizard opens with Occasion (sets `category`) and Goals
(`invitation_card` / `slideshow` / `website`, any combination —
`events.wizard_goals`), which decides which later steps even appear
(see `features/start/wizard-steps.ts`'s `resolveWizardSteps`). Picking
only Invitation Card and/or Slideshow (no Website) skips account
creation entirely — the Review step just offers a direct download.
Picking Website leads to account creation
(`app/start/[token]/account`) and a payment step
(`app/start/[token]/payment`) offering Stripe or Razorpay (owner
picks which in `/admin/billing`) plus an optional promo code
(`/admin/promo-codes`) that bypasses payment entirely.

**Already signed in under a different product (Marketplace vendor,
Build RSVP / Form) and decide to build a full event site?** The
account step recognizes this (`getCurrentSupabaseUser()`,
`features/auth/actions.ts` — distinguishes "no session" from "session,
but no `admins` row yet") and shows "Use Your Existing Account" instead
of `AccountForm`'s signup fields — one click
(`claimDraftEventAsNewAdminAction`, `features/start/actions/event.ts`)
adds a client role to the *same* account and links this draft event to
it, no new password or duplicate identity. This is also how a
client-role admin whose account has no event yet gets linked (existing
`linkDraftEventToExistingAdminAction` — the new function is its
sibling for someone who isn't an admin at all yet). Build RSVP / Form's
dashboard (`/forms/dashboard`) has a "Website" pill in its header
pointing here — shown locked (with a Lock icon) until the account has
a client role, then unlocked and pointing straight at `/admin`.

AI Image and Slideshow generation are capped per draft (5 images, 3
renders — see `DRAFT_AI_IMAGE_LIMIT` / `DRAFT_SLIDESHOW_LIMIT` in
`features/start/actions/`) since both call real, per-use-billed APIs
and a draft link has no account/role to key a normal quota off of.

Abandoned drafts never auto-delete — review and remove them manually
from `/admin/drafts` (owner-only).

**Create Account drop-off leads.** When someone reaches the account
step (`features/start/account-form.tsx`) but doesn't make it through
cleanly — Supabase Auth's `signUp()` call itself errors, or they type
in an email/phone and leave the page without ever submitting — Krushna
Web Works gets an email at the fixed address in
`WIZARD_LEAD_NOTIFICATION.email` (`lib/constants.ts`, currently
`info@krushna53.com`), with a one-tap "Message them on WhatsApp" link
when a phone number was captured (the form has an optional Mobile
Number field for exactly this). The drop-off case is caught via
`navigator.sendBeacon` on `pagehide`/tab-close, since a Server Action
call isn't guaranteed to survive the page actually unloading — see
`app/api/wizard/account-lead/route.ts` and `services/wizard-leads.ts`
(which also writes a row to `wizard_account_leads` for a durable
record). Best-effort only: nothing is captured if the visitor never
typed an email or phone at all, and this can't automatically *send* a
WhatsApp message — there's no WhatsApp Business API wired into this
app, only the tap-to-open `wa.me` link.

### Custom Form Builder

A standalone, platform-wide form builder (#95-101) — completely
independent of the per-event RSVP system above. Anyone can build a
form with no account at all; an account is only useful afterward, to
see responses in a searchable dashboard.

**Building a form (no login):** `/forms/new` creates a draft and
redirects into `/forms/build/[token]` — a long random token in the URL
is the only credential needed to keep editing (same "possession of the
token is the credential" model as the event wizard's `/start/[token]`,
see `services/event-drafts.ts`). Bookmark that URL to come back later.
From there: set a title/description, an optional cover photo, an
optional notify-on-submit email, and add fields (short/long answer,
email, phone, number, date, dropdown, multiple choice, checkboxes —
each with a required toggle and reorderable). Hitting **Publish**
makes the form live at its public URL, `/f/[slug]`; fields can still be
edited after publishing.

**Creating an account:** offered right after publishing (never
required) — `features/forms/account-form.tsx` calls the same
`supabaseBrowser().auth.signUp()` pattern as the Marketplace vendor
signup (`features/business/signup-form.tsx`), then a Server Action
creates a `form_owners` row and claims that one form
(`custom_forms.owner_id`) in the same step. `form_owners` is a
deliberately separate, lightweight allowlist from the event-scoped
`admins` table (mirrors `services/business-auth.ts`'s
`business_accounts`) — one person can own many forms, with no event
relationship at all. Sign back in anytime at `/login` (see "Shared
sign-in (`/login`)" above — `/forms/login` still works too, it just
redirects there).

**Response dashboard** (`/forms/dashboard`, login required): every
form the account owns, and per-form at `/forms/dashboard/[formId]` —
search across every response, inline edit, delete, CSV export, and CSV
import (columns matched to field labels, same "best effort, skip
unmatched rows" shape as the Invitees CSV import). A form can be
closed (stops accepting responses, shows a friendly message at its
public URL) and reopened anytime from the same page.

**Storage & schema:** cover photos reuse the existing `gallery`
Storage bucket under a `custom-forms/{formId}/cover/` prefix (no new
bucket needed). Five new tables — `form_owners`, `custom_forms`,
`custom_form_fields`, `custom_form_responses`,
`custom_form_submission_requests` — see
`supabase/migrations/0046_custom_form_builder.sql` and
`0047_custom_form_submission_rate_limit.sql`. Response data is stored
as JSONB keyed by field id (not label), so renaming a field later
never orphans already-submitted answers.

**Spam defense** on the public submission (no login gate to lean on,
same problem every other public form in this app already solves):

- **Honeypot** — a hidden field real respondents never see or fill in
  (`features/forms/public-form-fill.tsx`); a bot that fills every field
  trips it, and the submission is silently no-op'd. Same pattern as
  the public RSVP form, public memory uploads, and template
  submissions (`features/rsvp/public-rsvp-actions.ts` etc.) — one
  proven convention reused rather than a new one invented.
- **Per-IP, per-form rate limit**
  (`services/custom-form-rate-limit.ts`) — mirrors the public AI Image
  tool's limiter shape (`services/public-ai-image-rate-limit.ts`,
  hashed IP + rolling window), but scoped per-form and looser (10
  submissions/IP/hour, 500/form/day) since this endpoint doesn't call
  a paid API — the risk here is junk responses and a flooded
  notify-email inbox, not runaway spend. Unlike the AI Image limiter,
  this fails **open** (allows the submission) if the rate-limit query
  itself errors, since blocking a real respondent over a transient DB
  hiccup is worse than occasionally missing a spam check on a free
  feature. IP is read via `headers()` in the Server Action itself
  (`lib/ip-hash.ts`'s `getClientIp` now takes a headers-like object so
  it works from both a Route Handler and a Server Action).

**Known limitations:** one respondent = one submission with no
duplicate-prevention (no per-respondent identity, unlike the
per-invitee RSVP system); no field-level answer validation beyond
required/type (e.g. no regex/min-max); a form can't be shared between
multiple owner accounts (single `owner_id`); no WhatsApp share button
or CSV-based pre-filled personal links yet (discussed as fast follow-
ups, not built this round).

**AI form generation** — at the top of the builder
(`features/forms/ai-form-generator.tsx`), before any manual field
editing, a builder can skip hand-building entirely two ways:

- **Describe it** — type a sentence (e.g. "a wedding RSVP with meal
  choice, plus-one, and a note for the couple") and the AI writes a
  title, description, and a full field set.
- **Upload a form image** — a photo or screenshot of an existing
  paper/PDF/web form; the AI reads it and rebuilds it as a live
  EveryMoment form. The image is sent as a base64 data URL built
  client-side and analyzed once — it's never uploaded to Supabase
  Storage or persisted anywhere, unlike every other upload path in
  this app.

Both call `lib/ai-form-generator.ts` (`generateFormFromPrompt` /
`generateFormFromImage`) via Server Actions in
`features/forms/builder-actions.ts`, using the OpenAI Responses API
(same `OPENAI_API_KEY` env var as AI Image/AI CSS/AI Avatar — see the
API keys reference table above; no separate key needed). The model
defaults to `gpt-5.6-luna` and can be overridden with
`OPENAI_TEXT_MODEL`. If `OPENAI_API_KEY` isn't set, both actions
return a friendly "not configured" error instead of failing — same
graceful-degradation behavior as the app's other optional AI features.

Generating **replaces** the form's title, description, and entire
field set — a confirmation dialog warns before this if the form
already has fields. This is a deliberately public, unauthenticated
endpoint (reachable by anyone holding the form's draft_token, which
is trivial to obtain — just visit `/forms/new`), so it's rate-limited
separately from response submission and **fails closed**:
`services/custom-form-ai-rate-limit.ts` caps it at 5 generations/IP/
hour and 100/day platform-wide, same fail-closed reasoning as the
public AI Image tool, since this calls a paid API rather than the
free response-submission endpoint above.

**RSVP instance wizard** — `/forms/new` (`features/forms/new-form-wizard.tsx`)
is now a short wizard instead of an instant redirect into the builder:

1. **What kind of RSVP is this?** — an occasion picker
   (`lib/form-category.ts`'s `FORM_CATEGORY_OPTIONS`: Wedding,
   Birthday, Baby Shower, Anniversary, Retirement, Corporate Event,
   Reunion, or General/Other for anything that isn't an RSVP). A
   narrower list than the full event-category set
   (`lib/event-category.ts`) — Obituary/Workshop/Education/Live
   Stream are odd fits for "RSVP instance" and fall under General
   instead.
2. **Generate with AI, or build it yourself?** The draft form is
   created at this point, tagged with the chosen category.
3. Picking **AI** shows the same prompt/upload panel described above
   (`features/forms/ai-form-generator.tsx`, reused rather than
   duplicated); the chosen category is threaded into the model as
   light context (`lib/ai-form-generator.ts`'s `categoryContext`), so
   "a Wedding RSVP" nudges the AI toward attendance/guest-count/meal
   fields even from a short prompt. Picking **yourself** drops the
   builder straight into `/forms/build/[token]` pre-seeded with that
   category's starter fields (`FORM_CATEGORY_STARTER_FIELDS`) — fully
   editable/deletable, just a head start. The category itself stays
   editable afterward from a select in the builder's title card.

**"RSVP" dashboard role** — a self-service toggle at the top of
`/forms/dashboard` ("All Forms" / "RSVP Forms Only"), backed by a new
`form_owners.role` column (`owner` | `rsvp`,
`services/custom-forms.ts`'s `updateFormOwnerRole`). **New accounts
default to `rsvp`** (the column's DB default as of migration
`0051_form_owners_default_role_rsvp.sql`) — a first-time builder's
dashboard starts scoped to RSVP-category forms only; switching to
"All Forms" (`owner`) shows everything, including any General/Other
forms. Existing accounts created before this default changed keep
whatever role they already had. "RSVP" filters that account's own
dashboard down to forms whose category isn't General/uncategorized
(`lib/form-category.ts`'s `isRsvpCategory`). This is deliberately *not*
an invite/permission
system — the Custom Form Builder has no team or sharing concept (one
form has exactly one `owner_id`), so there's no one to grant someone
else the role; it's a persistent view filter on an account's own
forms, not access control. A genuine invite-based "give a teammate
RSVP-only access to forms I built" system would need a real
sharing/ownership model and was explicitly scoped out as a bigger,
separate build.

An `rsvp`-role dashboard also shows a gold banner above the toolbar —
"Not just for RSVP — want a full event website too? Start building
free" — linking to `/start`. Since a first-time builder lands on this
role by default, this is the one place that connects "I just wanted an
RSVP form" back to the fuller platform (hero, gallery, timeline, guest
uploads, RSVP together), for anyone who didn't arrive through `/start`
in the first place. Disappears once the account switches to "All
Forms" (`owner` role) — at that point they've already shown this tool
is what they wanted standalone.

**AI generation usage & cost report** — `/admin/usage`'s "Build a
Form — AI Generation" section (owner-only, platform-wide — this
feature has no `event_id`, so it doesn't fit the per-event breakdown
elsewhere on that page). Backed by `services/form-ai-usage.ts`,
reading `custom_form_ai_generation_requests`, which now records real
OpenAI token counts per call (`input_tokens`/`output_tokens` from
`response.usage`, migration `0050_custom_form_ai_generation_usage_detail.sql`)
alongside mode (`prompt`/`image`), model, and the form's category —
not just the `ip_hash`/timestamp it started as for rate-limiting.

The report shows: total estimated cost, generation count (prompt vs.
image split), total input/output tokens, cost by RSVP category, and a
14-day trend. Token counts are **real**, pulled straight from the
OpenAI response; the dollar figure is an **estimate** — it multiplies
those real tokens by a published per-token rate
(`lib/usage-pricing.ts`'s `TEXT_MODEL_PRICING_USD_PER_1M_TOKENS`, GPT-5.6
Luna at $0.20/$1.20 per 1M input/output tokens as of this writing,
sourced from a third-party rate-card aggregator, checked August 2026)
rather than a live pull from OpenAI's billing API — same "estimate,
not invoice" caveat the AI Image/Shotstack figures above already
carry. Verify against your actual OpenAI billing dashboard if this
number matters for accounting, and update the constant in
`lib/usage-pricing.ts` if you override `OPENAI_TEXT_MODEL` to a
different model or OpenAI's published rates change.

### Platform Utilization

`/admin/platform-usage` (owner-only) — "how much of the Supabase plan
is in use, and which accounts are driving it." Two things that used to
be separate concerns, combined:

**Supabase plan capacity vs. actual usage** — database size, Storage,
and Monthly Active Users, each shown as a progress bar against this
project's Pro plan quotas (`lib/platform-limits.ts` — 8 GB DB, 100 GB
Storage, 100,000 MAU, confirmed against supabase.com/pricing and the
Compute and Disk docs on 2026-08-13). The real numbers come from three
tiny SECURITY DEFINER Postgres functions
(`supabase/migrations/0053_platform_capacity_stats.sql`, exposed only
to `service_role` — `pg_database_size`, a `storage.objects` byte sum
per bucket, and an `auth.users` count/28-day-active count) since none
of that system-catalog data is reachable through the normal PostgREST
table API this app otherwise uses. A "Capacity outlook" panel turns
those into a plain-language estimate: at current per-event Storage
averages, roughly how many total events this plan's included Storage
allowance could hold before overage kicks in (cheap even then, at
$0.0213/GB) — and a note that **compute** (CPU/connections), not any
of these three quotas, is the real limiting factor for *simultaneous*
traffic (many admins editing at once, or a surge of guests uploading
during an event's live window).

⚠️ **This project is running Nano compute despite being on a paid
plan** — Supabase bills Nano at the same price as Micro for paid orgs
but doesn't auto-upgrade it (a compute change causes brief downtime).
The dashboard flags this directly: upgrading to Micro (Dashboard →
Settings → Infrastructure) costs nothing extra and raises the
recommended max database size from 0.5 GB to 10 GB. Compute tier isn't
readable via any API this app can reach, so this flag is a hardcoded
observation (`services/platform-capacity.ts`) — flip it to `false`
once you've actually upgraded.

**Per-account estimated cost**, split by product since each has
genuinely different metered tools:
- **Events/admins** — extends `/admin/usage`'s existing per-event AI
  Image + Shotstack figures with a Storage-cost column: what that
  event's Storage bytes would cost *if* billed at Supabase's per-GB
  overage rate. This is a proxy for "who's the heaviest consumer," not
  a real line item — deliberately kept out of `/admin/usage`'s own
  `estimatedTotalCostUsd` (that page's copy already tells the owner
  storage isn't included there) and only combined into a grand total
  on this page.
- **Build RSVP / Form owners** — new
  (`services/form-ai-usage.ts`'s `getFormAiUsageByOwner`): the AI
  form-generation spend `/admin/usage` already tracks platform-wide,
  now attributed per form-owner account by joining
  `custom_form_ai_generation_requests.form_id` → `custom_forms.owner_id`
  → `form_owners`. Generations with no `form_id` (drafting a brand-new
  form from a blank slate, before it exists yet) show as
  "Unattributed" rather than being silently dropped, so the numbers
  still sum to the platform-wide total.
- **Marketplace vendors** — not shown; this product has no metered
  paid-tool usage anywhere in the app today, so there's nothing to
  attribute per account yet.

### Custom Domains

**What exists today:** a host can ask for a custom domain from the
admin dashboard's FAQ chatbot (bottom-right, "Can I use my own custom
domain?") — it emails you and saves the request to `/admin/inquiries`.
There's no automatic routing yet, so getting an actual domain live
still takes manual work on your end:

1. In Netlify (Site settings → Domain management → Add a domain),
   add the client's domain to **this** site.
2. Give the client the DNS records Netlify shows you (usually an A
   record to Netlify's load balancer IP, or a CNAME if it's a
   subdomain) to add at their registrar. Netlify auto-provisions an
   SSL certificate once DNS resolves.
3. The catch: this app currently has one `EVENT_SLUG` (`lib/constants.ts`)
   that the homepage and admin dashboard are hardcoded to, and every
   other event only has a `/events/[slug]` path — there's no built-in
   way yet for a second custom domain on the *same* deployment to show
   a *different* event at `/`. Two ways to work around that today:
   - **Quick, single-client:** point the domain at this same Netlify
     site and change `EVENT_SLUG` to that client's event slug, then
     redeploy. Only works for one "primary" custom-domain client at a
     time on this deployment.
   - **Scales per client:** deploy a second copy of this same
     codebase as its own Netlify site (same repo, different branch or
     a duplicate site pointing at the same Supabase project, with
     `EVENT_SLUG` set to that client's slug), and point their domain
     at that site instead. More Netlify sites to manage, but each
     client's domain "just works" independently.

The real fix — and the natural next step if you get more than a
couple of custom-domain requests — is Next.js middleware that reads
the incoming `Host` header, looks up the matching event by a new
`events.custom_domain` column, and rewrites to `/events/[slug]`
internally. That turns steps 1-2 above into the entire process (no
`EVENT_SLUG` juggling, no extra Netlify sites), since every domain
would route through the one deployment already checking the database
on every request. Not built yet — ask if you'd like it added.
