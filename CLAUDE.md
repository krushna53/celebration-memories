# CLAUDE.md — Celebration Memories (as-built)

This file documents what's actually **built and working** in this
codebase today, as a quick-orientation reference for future Claude
sessions (or a developer) picking this project back up. It's a
companion to two other docs, not a replacement for either:

- **`/CLAUDE.md`** (one directory up, in the project root) is the
  original product spec and phased delivery plan this build started
  from — birthdays only, a fixed 6-phase roadmap. Useful for the
  original intent; badly out of date on scope (the platform has grown
  far beyond it — multi-event, multi-role admin, a business/vendor
  marketplace, games, AI features, a full self-serve wizard, and more).
- **`README.md`** (this directory) is the detailed, user-facing status
  doc — setup instructions, deployment, and long prose write-ups of
  most admin features with exact config steps (env vars, API key
  signup, SQL snippets). It's the right place to look for **how to
  configure or operate** a feature. This file is the right place to
  look for **what exists and how the code is organized**, including a
  few feature areas README.md doesn't cover yet (Games, the Business/
  Marketplace directory, Planner) and everything added most recently
  (Event Day, AI Avatar, per-event timezones, the mobile upload/
  recording rework).

If the two ever disagree on a specific config step, trust README.md —
it's the more actively maintained operational doc. If they disagree on
what's actually implemented, trust the codebase itself over either.

---

## Stack

Next.js 15 (App Router) · TypeScript (strict, `noUncheckedIndexedAccess`
on) · Tailwind CSS v4 · Supabase (Postgres + Storage + Auth + Edge
Functions) · Framer Motion · GSAP. Deploys to **Netlify**
(`@netlify/plugin-nextjs`, see `netlify.toml`) — not Vercel.

## Repo layout

Feature-based, not type-based, per the original CLAUDE.md's
architecture mandate:

```
app/            Next.js routes (App Router) — thin, mostly compose features/
features/       One folder per feature area — components + actions.ts (Server Actions)
services/       Server-only data-access layer (supabaseAdmin, business logic)
lib/            Framework-agnostic helpers, config-driven registries, third-party clients
types/          Shared TypeScript types
components/     Generic/shared UI (not feature-specific) — layout, ui primitives, motion
hooks/          Shared client-side hooks
supabase/       Migrations, seed data, Edge Functions
templates/      The 5 visual event templates (see "Templates" below)
docs/           risk-analysis.md, business-growth-guide.md — planning docs, not user-facing
```

## Core conventions

These patterns are used consistently everywhere — worth knowing before
touching any feature:

- **Server Actions return a result object, never throw to the caller.**
  Shape is either `{ success: true; data: T }` / `{ success: true }` or
  `{ success: false; error: string }`. Every actions.ts file follows
  this; UI code always checks `.success` before touching `.data`.
- **`supabaseAdmin()`** (`lib/supabase/admin.ts`) is the service-role
  client used for essentially all server-side reads/writes — RLS is
  enabled on tables but with no public policies, so authorization is
  enforced in application code (Server Actions/services), not
  database-level policies.
- **"Possession of a token is the credential."** Guests never log in.
  A guest's invite token (`/invite/[token]`), a draft's
  `draft_token` (`/start/[token]`), a game's share token
  (`/games/[token]`), an Event Day private share token, and a business
  account's own session are all bearer-token trust models — every
  Server Action that takes one **re-resolves** the underlying
  record from the token server-side rather than trusting any id the
  client hands back. This shows up as a repeated pattern: `const found
  = await getXByToken(token); if (!found) return { success: false,
  ... }`.
- **Admin auth is Supabase Auth + an `admins` allowlist table**, not
  Supabase Auth alone — being signed in isn't suffient, the account
  needs a row in `admins`. Every `admins` row has a `role` of `owner`
  or `client`; enforcement is three layers (nav visibility, a redirect
  guard per restricted page, and a `requireOwner()`/
  `requireAdminForEvent()` check inside every owner-only or event-
  scoped Server Action) so a client-role admin can't reach another
  event's data even by guessing a URL. See `lib/admin-roles.ts`
  (`CLIENT_ALLOWED_PATHS`) and `lib/admin-event.ts`
  (`resolveAdminEvent()`, `requireAdminForEvent()`).
- **One login can manage several events.** `admin_event_memberships`
  (admin, event, role) is the source of truth for every non-owner;
  `admins.event_id` is only their "primary" event (mirrored into
  memberships by a trigger, so older provisioning paths still work).
  `getCurrentAdmin()` returns the event being managed — the switcher's
  choice (cookie, `lib/admin-active-event.ts`), else primary, else
  newest — plus `memberships`; event-scoped gates call
  `adminForEvent(admin, eventId)` to re-check membership and role for
  *that* event. Never authorize with `admin.eventId === eventId` alone.
- **Which event an admin page shows** is never hardcoded — it resolves
  through `resolveAdminEvent()`: a non-owner sees the event they're
  currently managing (see above; "Switch event" under the header when
  they have several); the owner sees whichever event they last picked
  from `/admin/events` (same cookie), falling back to the flagship
  `EVENT_SLUG` event (`lib/constants.ts`) with nothing selected.
- **Uploads go straight from the guest's browser to Supabase Storage**
  via a short-lived signed URL — never through a Next.js Server
  Action/route as a file body (keeps requests small on mobile data and
  avoids Netlify payload limits). Two-step pattern everywhere:
  `requestUploadUrl`/`createSigned*Upload` (server mints the signed
  URL) → browser PUTs the file directly to Storage → `confirmUpload`/
  `confirmMediaUpload` (server records the DB row). MIME-type
  validation happens **twice** — once in application code
  (`types/memory.ts`'s `ACCEPTED_MIME_TYPES`) and once at the Storage
  bucket level (`allowed_mime_types`, set via migration) — both must
  agree or an upload that passes one check still gets rejected by the
  other.
- **Long-running/expensive work runs in a Supabase Edge Function, not
  a Next.js Server Action or Netlify Function.** OpenAI image
  generation and Shotstack slideshow rendering both routinely exceed
  Netlify's synchronous function time limit; Supabase Edge Functions
  get a much longer wall-clock budget. AI Image is a single synchronous
  Edge Function call; Slideshow Video (Shotstack renders are genuinely
  async) uses a submit-then-poll pair of Edge Functions instead. A
  Netlify Background Function was tried first for AI Image and
  abandoned after a hard-to-diagnose platform-level failure — see
  README.md's collapsed "Why not a Netlify Background Function?"
  section for the full postmortem before reaching for that pattern
  again.
- **Config-driven registries, not hardcoded switches.** Templates
  (`lib/template-catalog.ts` + `lib/templates.ts`), event categories
  (`lib/event-category.ts`), and the homepage section order
  (`events.section_config`, `lib/section-registry.ts`) all work this
  way — adding a new template/category/section is additive (one new
  registry entry), never an if/else added to existing code.
- **Optional paid integrations degrade gracefully.** AI Image, AI CSS,
  Slideshow Video, Domain Search, Resend email, and the AI Avatar all
  check for their API key/config at call time and show a "not
  configured" message instead of erroring when it's unset — the rest
  of the site is unaffected either way. Client-role admins are quota-
  capped per event on every AI feature (`events.ai_image_generation_limit`,
  `ai_css_generation_limit`, `slideshow_video_generation_limit`,
  `ai_avatar_daily_message_limit`); the owner is exempt from all of them.

## Feature inventory

### Public event site

Hero → Countdown → Invitation → Event Details → Gallery → Timeline →
RSVP → Wish Message → Memory Wall, per-event and reorderable/hideable
independently (`features/event-landing/`, backed by
`events.section_config`). Available at `/` (the flagship
`EVENT_SLUG` event) and `/events/[slug]` (any event, public or
private — visibility only controls whether it's listed on the public
`/events` directory). 5 visual templates (Royal Gold, Floral Pastel,
Minimal White, Kids Cartoon, Neon Party) share the exact same section
stack and only swap CSS custom properties + a named animation
personality — see `templates/`.

### Family vs. corporate segment (added 2026-10-12)

The wizard's first question (`/start`, then the Occasion step) is family
or corporate. The segment is **derived from `events.category`** (only
`corporate` and `workshop` are corporate) via `lib/event-segment.ts` —
no column, so existing events are unaffected. All features are shared;
only copy/defaults differ, looked up from `SEGMENT_COPY` /
`SEGMENT_OCCASIONS`. Corporate occasion tiles (Conference, Annual Day…)
reuse the `corporate` category and prefill `events.occasion`; corporate
gallery chapter names are seeded into `events.gallery_chapter_titles`.
Pass `category` to a shared section to get segment copy (see
TimelineSection, MemoryWallSection). Roadmap: `docs/corporate-events-plan.md`.
Agencies brand their events from `/admin/branding` (`services/host-brands.ts`,
keyed by the owning account `events.owner_user_id`); a per-event override
lives in `events.cobrand_name/url` (`services/event-cobrand.ts`).

### RSVP forms, WhatsApp contact, card-matched & private templates (added 2026-10-13)

- **Configurable RSVP forms** — `lib/rsvp-config.ts` (shape, presets,
  `buildRsvpSchema`, `pickAnswers`), stored in `events.rsvp_config` (null =
  the original form), answers in `rsvps.answers`. Built at `/admin/rsvp-form`
  or the optional wizard step `rsvp-form`. Both RSVP forms render
  `features/rsvp/rsvp-config-fields.tsx`; both Server Actions re-load the
  config and validate against it (the public form always requires phone).
- **WhatsApp contact** — `events.whatsapp_contact` (wa.me digits),
  `services/event-extras.ts`, shown next to RSVP by
  `features/event-landing/whatsapp-contact-button.tsx`; set in Event
  Settings or read off the invitation card.
- **"Matched to your card" template** (`card-match`) — the card reader also
  returns the card's colours + font style → `events.card_theme` →
  `lib/card-theme.ts` builds the palette. Wizard card reads apply it when
  the event is still on the default template; Templates page has "Build a
  template from my card". Only offered to events with a card theme.
- **Private templates** — `TemplateSummary.access` (`emails`, `eventIds`),
  checked by `canUseTemplate()` in every picker (`templatesForEvent()`),
  both preview routes and both save actions (`assertTemplateAllowed()`).
  First one: `humanos` (HumanOS Learning and Consultancy LLP).

### Guest experience

- **RSVP** — personal `/invite/[token]` link with automatic
  identification + visit tracking, or (if enabled per event) public
  self-service `/events/[slug]/rsvp` matched by phone number.
- **Guest uploads** — photos/videos/audio + a Guest Book, reachable
  from a personal invite link (`app/invite/[token]/page.tsx`) or the
  public no-token `/events/[slug]/memories` page
  (`PublicMemoryUploader`, name-only identification). See "Mobile
  upload/recording rework" below for the current UI in detail — this
  changed substantially in the most recent work on this project.
  Everything lands in an admin moderation queue (`approved = false`)
  before it can appear on the public Memory Wall.
- **Event Day** (`/event-day/[token]`, added this round) — a guest-
  facing page showing the time-blocked event schedule (e.g. "11am–12pm
  Cake Cutting, 12–1pm Lunch...") and the menu (buffet or à la carte,
  with dietary tags). Two visibility modes set per event
  (`events.event_day_mode`): `public` (open like the Timeline, no
  gate) or `private` (phone-verified against the invitee list, same
  normalize-and-match pattern as public RSVP). See
  `features/event-day/`, `features/admin/event-day/`,
  `services/event-day.ts`.
- **AI Avatar** (added this round) — an optional chat widget on the
  event homepage (`features/event-avatar/`) that acts as a host/
  greeter and nudges guests toward playing games, RSVPing, or
  uploading a memory. Backed by OpenAI's Responses API
  (`lib/ai-avatar-chat.ts`), rate-limited per event per day
  (`events.ai_avatar_daily_message_limit`, `ai_avatar_messages`
  table — a daily counter, not the all-time caps AI Image/CSS use,
  since this is guest-facing/unbounded traffic). Speaks its replies
  via OpenAI TTS (`lib/ai-avatar-voice.ts`, base64 audio, no Storage)
  and accepts spoken input via the Web Speech API
  (`SpeechRecognition`, feature-detected). Toggled on/off with the
  daily limit in Event Settings.
- **Games** (`/games/[token]`) — Housie/Tambola and Word Search games
  for events, token-gated the same way as everything else guest-
  facing. Ticket-based play, a "call state" (drawn numbers so far),
  attempt tracking, and prize claiming. See `features/games/`,
  `services/games.ts`, `lib/housie.ts`/`lib/word-search.ts` for the
  game logic itself.

### Admin dashboard (`/admin`)

Overview + analytics (RSVP breakdown, upload counts, most active
guests, a self-hosted Visitor Funnel), Event Settings (everything
about the event — see below), Invitees (CRUD, CSV import, WhatsApp
bulk-send queue), Memories (approve/feature/delete + bulk media
export), Check-In, Gallery, Timeline, Templates, and every optional AI/
integration feature listed in README.md (AI Image, AI CSS, Slideshow
Video, Domain Search, referrals, Contact Us inbox, Share Image
composer). Owner vs. client role visibility enforced per the "Core
conventions" section above. A spotlight feature tour
(`lib/admin-tour-steps.ts`) auto-plays once per admin.

**Event Settings** (`features/admin/event-settings/`) is the single
biggest admin surface — honoree/host/tagline, date & time (now
timezone-aware, see below), venue + maps, dress code, visibility,
WhatsApp invite message template, public RSVP/memories toggles, AI
Avatar on/off + daily limit, section order/visibility drag list, and
Custom CSS (with an AI-assisted "Generate with AI" helper, blocklist-
validated before saving either way).

### Timezone (added this round)

Every event now has its own IANA timezone (`events.timezone`, default
`Asia/Kolkata`) instead of the app assuming India Standard Time
everywhere, which used to make an event entered as "11:00 AM" render
as some other time depending on where the page happened to be viewed/
built. Event Settings has a "Detect" button that geocodes the venue
address (`lib/timezone-lookup.ts` — free OpenStreetMap Nominatim +
the `tz-lookup` npm package, deliberately avoiding Google's paid Maps/
Geocoding/TimeZone APIs since there's no Google API key anywhere in
this project) plus a manual override `<select>`
(`lib/timezone.ts`'s `listSupportedTimezones()`, backed by
`Intl.supportedValuesOf`). Every date/time shown anywhere — homepage,
invite page, RSVP page, countdown, Event Day, the big-screen
slideshow — now threads the event's actual timezone through
`formatEventDate`/`formatEventTime` (`lib/timezone.ts`, DST-safe via
an `Intl.DateTimeFormat` round-trip technique rather than adding
`date-fns-tz`). Pure calendar dates (like `occasion_date`, no time-of-
day) deliberately use a separate UTC-anchored `formatCalendarDate` —
never run through the instant-aware formatters, or the displayed day
could shift for negative-UTC-offset zones.

### Mobile upload/recording rework (added this round)

The in-browser video/audio recorder (`features/uploads/components/
video-upload.tsx`, `audio-upload.tsx`, shared queue UI in
`upload-queue.tsx`) went through a significant mobile-usability pass:

- **Fullscreen camera/mic view** (`fixed inset-0`, like a native camera
  app) instead of a small boxed-in preview, with Pause/Cancel/Stop in
  a control bar **below** the video (never overlaid on top of it). A
  live camera preview opens as soon as the guest lands on the record
  view (`useMediaRecorder`'s `openPreview()`/`closePreview()`,
  `hooks/use-media-recorder.ts`), with a pulsing "Turning on your
  camera..." state while the browser negotiates permission/hardware.
- **After a take, "Done — Review & Upload" is the primary button**
  (big gold pill) with "Record Again" as a clear secondary action —
  this used to be reversed (small text link buried under a still-
  prominent "Start Recording" button), which usability testing showed
  guests missing entirely.
- **Closing the recorder mid-recording finalizes instead of
  discarding** — tapping the close (X) button while still recording
  now calls `stop()` not `cancel()`, so a guest who taps the wrong
  button never silently loses a take.
- **A back-button guard** (`MediaUploadsSection`, history-decoy +
  `popstate` trick, plus `beforeunload`) intercepts the phone's back
  button/gesture while there's an unsaved recording (in progress, or
  captured but not yet uploaded) and shows a dialog — Upload Now, Keep
  Editing/Keep Recording, or Leave without saving — instead of
  silently navigating away and losing it.
- **Every queue item has a live local preview** (thumbnail for photos,
  a full-width native player for video/audio, built from the picked/
  recorded `File` via `URL.createObjectURL` — works instantly, before
  the network upload even finishes) plus, once uploaded, a proper
  Delete (with confirm) and a one-tap "Delete & record again."
  Deleting an uploaded item calls a real server action
  (`deleteUploadAction` → `deleteOwnMediaUpload` in
  `services/uploads.ts`) that removes both the Storage object and the
  DB row, ownership-checked against the guest's own invitee id — not
  just a local list removal.
- **Photos get a direct "Take a Photo" camera-capture button** (a
  second file input with `capture="environment"`) next to "Choose from
  Gallery" — no need for the full custom recorder UI for a single
  still shot.
- **webm recording support** — `MediaRecorder` can only produce WebM on
  every non-Safari browser (MP4 is Safari-only); this was silently
  broken for the feature's entire life until fixed by adding
  `video/webm` to `ACCEPTED_MIME_TYPES`, stripping codec-suffixed MIME
  types (`video/webm;codecs=vp8,opus` → `video/webm`) at both the
  recording source and server validation, and updating the Storage
  bucket's own `allowed_mime_types`.

### Guest Reels (added 2026-10-06)

After the event every opted-in guest gets a personal 9:16 MP4 (Instagram
Reels / WhatsApp Status) of the photos they're in with the guest of
honour. `/admin/reels` walks the host through it; data model + consent
rules are in `supabase/migrations/20261006140000_guest_reels.sql`.

- **Consent first.** A face photo is only stored together with a consent
  timestamp: guests add a selfie on the RSVP form or (after the event) on
  their invite link (`features/reels/consent-photo-picker.tsx`, token-gated
  `features/reels/actions.ts`); a host adding one for a guest, or the
  guest-of-honour photo (Event Settings card + `/admin/reels`), must tick
  "they agreed". Removing a photo clears consent, the file, and every
  match. Off by default per event (`events.guest_reels_enabled`).
- **Photo pool** = `event_photos` (host uploads after the event, reels-only,
  never on the Memory Wall) + approved guest Memory Wall `photos`.
- **Face matching runs in the host's browser** (`features/admin/reels/
  face-matcher.ts`, `@vladmandic/face-api` loaded from jsDelivr at runtime —
  not an npm dependency). Only results are stored (`reel_photo_scans`,
  `reel_photo_faces` with a normalised face box); no embeddings, no photos
  sent to an AI API. Threshold 0.5 + ratio test + min face size; the host
  can tap a wrong name on a photo to remove that match.
- **Rendering**: `services/guest-reels.ts`'s `queueGuestReel` builds the
  Shotstack edit server-side (`lib/guest-reel-edit.ts` — face-aware 9:16
  crop, intro/captions/outro, `lib/reel-music.ts` presets) and stores it on
  `guest_reels`; the `guest-reel-render` Edge Function only ever submits
  that stored edit (no caller-supplied slides) and copies the result into
  the `videos` bucket. Client admins are capped by
  `events.guest_reel_render_limit` (counts re-renders).
- **Sharing**: reel on `/invite/[token]#reel` and public
  `/reels/[shareToken]` (noindex) — native share sheet with the MP4 file
  (Instagram/WhatsApp on phones), Download, WhatsApp link.

### Life Story — biography + AI film (added 2026-11-24)

`/admin/life-story` (owner + client): the family's story (Google Doc
downloaded as .docx — text extracted in the browser with mammoth — or
pasted) plus their photos become a biography page
(`/life-story/[shareToken]`, off until the host shares it, noindex), a
printable A4 PDF book (built client-side, `features/life-story/pdf-book.tsx`)
and a narrated 16:9 film. One `life_stories` row per event, subject =
honoree. The `life-story` Edge Function (service-role JWT only; deployed with
verify_jwt on) does the paid work: `structure` (one OpenAI call reads
story + photos → chapters, captions, film script), `film_start` (TTS per
scene + Grok Imagine image-to-video for ≤6 chosen photos via xAI
`/v1/videos/generations`) and `film_tick` (polled; copies clips, builds the
Shotstack edit in `edit.ts`, stores the MP4). Files live under
`<eventId>/life-story/` in gallery/audio/videos; `services/media-access.ts`
opens them to visitors only while shared. Client caps:
`life_stories.structure_limit` / `film_render_limit`. Full notes:
`docs/life-story.md`. Tests: `tests/life-story.cjs`.

### Biography events (added 2026-11-25)

Occasion **Biography / Life Story** (`category = biography`): the wizard runs
just two steps (`/start/<token>/story`, `/start/<token>/book`) using the Life
Story panels via `LifeStoryActionsProvider`; the event page uses the
`bestseller` template (book-cover hero → **Read the Book** at
`/events/<slug>/book`, the AI-drawn life timeline, gallery, memories). The book
reader (`features/life-story/book-reader.tsx`) paginates like a printed
bestseller. Film optional. Details: `docs/life-story.md`.

### Invitation studio (moved from krushna-53-invitations, 2026-12-21)

The EveryMoment Wedding studio from the separate `krushna53/krushna-53-invitations`
site, copied in as-is (plain JS/JSX, no Supabase, no accounts):

- **URLs**: every wedding page lives under `/weddings` (the `WI`
  constant, `features/invite-studio/lib/routes.mjs`; links build on it). Home
  `/weddings` (the old site's homepage), wedding designs
  `/designs` + `/designs/<design>[/checkout]`, and in `app/(invite-studio)/weddings/`:
  card builder `/create`, `/create-my-invitation`, card catalogue `/cards` (was
  `/templates` there) and plans `/pricing`, reels `/reels`, `/reels/create`, AI reels
  `/reels/ai`, love-story reels `/create/story`, `/reels/stories[/<id>]`, demos
  `/websites`, `/websites/demo`, `/websites/demo-garden`, and the samples `/websites/wedding-kabir-aditi`
  (the `demo-wedding-kabir-aditi` event), `/websites/wedding-kaushik-ankita`, `/websites/wedding-nikhil-rhea`,
  Sacred Garden maker `/websites/create`, `/journey-demo`, guest view `/preview`, `/faq`
  (all with the `/weddings` prefix). The old URLs (`/wedding-invitations/*`, `/designs/wedding/*`,
  `/cards`, `/reels/create`, `/wedding-websites/*`…) 308-redirect there (next.config.ts).
  Not moved: `/wedding/<slug>`, `/i/<id>`, `/reels/<shareToken>`, `/api/*`.
- **Gallery** (`/weddings/designs`): first the complete sample websites (`weddingWebsiteCatalog` in
  `features/weddings/preview-catalog.ts`: Sacred Garden, Royal Elephant, Curtain Card), then the editor's designs
  (`weddingPreviewCatalog`). Every card has the same Edit design + Pay buttons; the websites open the
  website maker (`?design=<slug>`), the others the wedding editor.
  Royal Elephant (`/websites/wedding-kaushik-ankita`) came from the `openings` branch (PR #9): React markup in
  `features/wedding-showcase/RoyalElephantInvitation.jsx`, CSS/JS/art in `public/invites/royal-elephant`; its
  `script.js` fills in a couple's details (`re-content` event), and the card stays closed until they are in.
- **Header and footer**: every page under `/weddings` has the wedding ones (`SiteHeader`, `SiteFooter` in
  `components/ui.jsx`), except demos, design previews and the guest view, which have none. Pages built with Tailwind
  (`/designs`, its checkout, `/websites/create`) get them from `components/WeddingShell.jsx`, not `SiteShell`.
  `SiteHeader` is the main site menu (`Navbar` + `PLATFORM_NAV_LINKS` from `features/platform/nav-links.ts`, same as every
  other landing page); the wedding pages are the hover list under its "Weddings" (no second row). Inside `.invite-studio` it sits in `.site-chrome`, which studio.css's resets skip.
- **One login page**: `/login` serves admin, vendor, forms and wedding accounts (Google, password or an emailed link).
  A couple's Pay / Save draft comes there with `?next=/account/weddings/resume…` (`weddingLoginNext()` allows nothing else);
  without a dashboard of their own, a couple lands on their wedding.
- **Styles**: the route group's layout wraps everything in `.invite-studio`, and
  `features/invite-studio/studio.css` (the old site's global CSS) only applies
  inside it, through `:where(.invite-studio)` so specificities are unchanged. It
  also undoes Tailwind's preflight inside the wrapper. Its keyframes are
  prefixed `studio-`. Fonts are `@fontsource` packages imported by that layout.
- **Code**: `features/invite-studio/{components,lib}`. The demos reuse the
  section components in `features/sacred-garden/components`.
- **APIs** (were Netlify Functions there, Netlify Blobs here too, local
  `.local-invite-studio/` off Netlify — `features/invite-studio/lib/stores.mjs`):
  `/api/invitation` + `/i/<id>` (shared invitations), `/api/scene` (uploaded art),
  `/api/ai-video/*` (Grok reels), `/api/translate` (Google Translate, also used by
  Sacred Garden's language switch).
- **Pay to download** (card + reel makers): previews are half-size, no watermark
  (`lib/preview-paint.js`, `protect` on InviteCanvas/ReelCanvas); PNG, PDF, print and MP4
  open only after a Cashfree payment (`components/StudioPurchase.jsx` → `/api/studio-orders`,
  `lib/studio-orders.mjs`; orders in Blobs `studio-orders`, price from `lib/plans.js`, unlocked
  30 days per browser). Files are drawn in the browser, so this is not tamper-proof.
- **Website maker** (`/websites/create`): makes Sacred Garden, Royal Elephant and Curtain Card websites. The form's
  `showcase` field is the design ("" = Sacred Garden): `features/sacred-garden/lib/website-designs.js` (fields and sample
  per design), `lib/design-content.js` (the form in each design's shape), `WebsiteDesign.jsx` (published page and preview);
  the two others are previewed in an iframe (`/websites/create/frame`, `DesignFrame.jsx`). Every section of
  the preview has a pencil for all of it; a click or tap on any text or picture edits that one, and under the mouse it shows
  a small pencil (always shown only on an opening, the music button, maps and videos; `EditPencils.jsx`; where they go
  and what they open: `lib/edit-spots.js`), also full screen in the two framed designs (Preview → Edit here). They open the form's
  own fields, and words and pictures the form does not have (`lib/page-parts.js`: "Son of", "Tap to open", bouquets…), saved in
  `design_config` only when changed. The buttons over the preview are for what has no place on the page (music, link, colours…).
  Any design can play one of the wedding editor's openings in place of its own (`openingFilm`; `lib/openings.js`, `ChosenOpening.jsx`).
  The form stays as it is: a new text or picture in a design goes in page-parts, not in `FORM_GROUPS`. Pay ₹499 / Save draft, like the wedding editor. A guided
  wedding with `template_slug = sacred-garden`, held by its own cookie (`em_guided_garden`) until sign-in
  (`features/sacred-garden/guided-{store,actions,editor}`), then the same `/account/weddings/<id>` pages for payment,
  address, publishing and editing. The price includes 3 wax seals (`INCLUDED_SEALS`, counted per website in the
  envelope store, no owner code; `+1 seal` at `/admin/editing`). The wizard and `/admin/wedding-design` still use `features/sacred-garden/actions.ts`.
- **Wedding editor** (`/events/wedding/edit`, `/account/weddings/<id>/edit`): the other 17 designs (`templates/PunjabiWedding`), form on the
  left, preview in an iframe. The preview has the same pencils: a design marks its texts and pictures itself with `data-edit="keys"`
  (`data-edit-at` = where the pencil goes, `data-ceremony="n"` around a ceremony; the regional invites get theirs in
  `lib/regional-invite/own-parts.ts`), and `features/wedding-preview/edit-spots.ts` says what each section opens. The panel in `editor.tsx`
  shows the form's own fields plus the words and pictures only the page has: `lib/wedding-parts.ts` (drawn with `say("key")`), saved in
  `design_config` only when changed (`"~"` = removed). A new text or picture in a design goes there and gets a `data-edit`, not a form field.
  Both editors start with a short tour of the preview's bar, once per browser (`maker-tour.js`; `tourSteps` in `editor.tsx`).
  The frame loads once and gets every change as a message (`preview-link.ts`, `preview-pencils.tsx`). Test: `tests/wedding-pencils.cjs`.
- **Shared links**: every wedding design has a picture without names, `public/punjabi-wedding/share/<design>.jpg` (1200×630 JPEG,
  under 300 KB); `features/weddings/share-image.ts` puts it in the page's tags. A new design needs one (`tests/wedding-share.cjs` checks).
- **Regional designs** (`lib/regional-invite`): `template.ts` stays as it is; what the page does beyond it (auto-scroll once open, all
  cards side by side on a computer, swiping on phones and tablets only) is in `page-extras.ts`.
  Gallery picture: `public/punjabi-wedding/regional/<id>/scene.webp` (3:2, no words in it); `components/DesignThumb` writes the names over it.
- **Env**: `XAI_API_KEY` + `AI_VIDEO_ACCESS_CODE` (16+ characters; AI reels and the
  Sacred Garden seal film both require it outside localhost), optional
  `XAI_MANAGEMENT_API_KEY` + `XAI_TEAM_ID` (credit balance),
  `GOOGLE_TRANSLATE_API_KEY`, optional `NEXT_PUBLIC_WHATSAPP_NUMBER`.
- **Tests**: `npm run test:invite-studio`. After adding a couple picture to
  `public/art/couples`, run `npm run sync-couple-art`.

### Invitation card reading cost

Every AI read in the wizard's "Your Card" step records real OpenAI token
counts in `ai_card_read_requests` (`services/card-read-usage.ts`), shown
with an estimated cost on the owner-only `/admin/usage` page.

### Birthday decor

`templates/shared/birthday-decor.tsx` — "HAPPY BIRTHDAY" bunting, rising
balloons (pop on click, tap-through on touch screens) and an opening
confetti shower, pure CSS, reduced-motion aware. Used by Kids Cartoon and
Balloon Pop.

### Search landing pages / SEO (added 2026-12-27)

One page per search, all copy in `features/seo/landing-pages.ts` (+ a tiny
`app/<slug>/page.tsx`); sitemap, footer and llms.txt read that list. Root
layout sets a self-canonical (`"./"`). Only `visibility = public` + published
events are indexable; published `/wedding/<slug>` sites, seeded demo vendors
and empty directory pages are noindex; unknown root URLs are real 404s. Never
claim Guest Reels or vertical video there. Plan: `docs/seo-plan.md`.

### Consultations, payment alerts and chat assistant (added 2026-12-27)

`/consultation` sells one-to-one Google Meet calls (`lib/consultations.ts` for
prices and slot rules, `services/consultations.ts`, owner page
`/admin/consultations`). Every confirmed payment to EveryMoment emails
`PAYMENT_ALERT_EMAIL` once: wrap new payment types in `withPaymentAlert`
(`services/payment-alerts.ts`). The site chat (`lib/assistant/`,
`features/assistant/`) answers from the site's own constants and only offers
server-priced links. Details: `docs/consultations.md`, `docs/assistant.md`.

### AI Marketing Manager (added 2026-12-28)

Owner-only `/admin/marketing`: weekly site scan (`product-discovery` Edge
Function), drafts from a Claude cloud task through `/api/marketing-mcp`
(owner OAuth, no approve action), publishing via the owner's existing Buffer
connector. Both approval gates live in the database
(`20261228130000_marketing_manager.sql`); never bypass `marketing_claim_post`.
No paid video provider is connected yet. Details: `docs/marketing-manager.md`.

### Platform admins: event and business (added 2026-12-31)

Between the all-powerful owner and per-event roles: the owner appoints any
number of **event admins** and **business admins** at `/admin/platform-admins`
(`platform_staff`: admin + area; one person can be both). An event admin sees
`/admin/event-accounts`, a business admin `/admin/companies` ("Business Accounts": Business Owner
sign-ups, last sign-in; Marketplace vendors are filtered out) — read-only lists, nothing else.
It is **not** an `AdminRole`: `admins.role` stays `client`, so no event, mailer or
media access comes with it. Rules in `lib/platform-staff.ts`; pages use
`requireStaffPage(area)` (`services/platform-staff.ts`); the list RPC
`list_platform_accounts` checks the caller again in the database. Tests:
`tests/platform-staff.cjs`, `tests/platform-staff-db.mjs`.

### People, roles and who has the Mailer (added 2027-01-01)

Owner-only `/admin/people` (`lib/people.ts`, `services/people.ts`) lists every login, newest first, and gives or
removes company, vendor, event admin and business admin; it can also delete an account. Removing a vendor deletes nothing: `set_vendor_removed`
sets `business_accounts.removed_at` and pauses the listing. The Event Mailer is for companies
(business accounts) and the owner, each with their own; not event hosts, vendors or event/business admins. Any new
way in must check `mailerAllowed` (`services/mailer/access.ts`); automatic emails go out only for accounts it allows. Tests: `tests/people.cjs`.

### Business / Marketplace directory

A second, largely independent product living in the same codebase: a
vendor directory (photographers, caterers, etc.) alongside the event-
invitation side. Vendors self-serve sign up/log in
(`/business/signup`, `/business/login`, `features/business/`), build a
listing (profile, gallery photos, services, FAQs, images —
`create-listing-form.tsx`/`listing-profile-form.tsx`), and submit it
for review before it appears publicly. Public-facing, SEO-structured
browsing at `/(category)/(city)/(subcategory)` and a `/discover`
directory (`features/discover/`, `services/marketplace-categories.ts`,
`services/marketplace-listings.ts`), individual listing pages at
`/listing/[slug]`. Has its own admin surfaces under
`/admin/marketplace` and `/admin/template-submissions`. `/roles`
(`app/roles/page.tsx`) is a persona-picker landing page pointing
different visitors (host vs. guest vs. vendor) toward the right start.

### Planner

A lightweight Trello-style task board (`features/planner/planner-board.tsx`,
`types/planner.ts`) — `PlannerTask` (todo/in_progress/done) and sticky-
note-style `PlannerNote`s, presumably for per-event planning checklists.
Newer, less thoroughly explored area than the rest of this doc — check
`services/event-planner.ts` and `app/admin/(dashboard)/planner` before
assuming behavior.

### Self-serve onboarding wizard (`/start`)

A new host can build an event with no account at all — a draft
`events` row authorized by a long random `draft_token` (same trust
model as a guest invite link). Occasion + Goals steps decide which
later steps appear at all; picking only Invitation Card/Slideshow (no
Website) skips account creation entirely. Picking Website leads to
account creation and a payment step
(`features/pricing/`, `lib/stripe.ts`, `lib/razorpay.ts`, promo codes
via `/admin/promo-codes` that bypass payment). See README.md's "Self-
Serve Onboarding Wizard" section for the full step-by-step.

### Payments

Two payment providers wired up (owner picks which one is active in
`/admin/billing`): Stripe and Razorpay (`lib/stripe.ts`,
`lib/razorpay.ts`), used by the onboarding wizard's payment step and
(per `lib/ccavenue.ts` existing too) possibly a third path — check
`services/payments.ts`/`services/wizard-payments.ts` before assuming
which is live in a given environment.

## Known gotchas worth knowing before diving in

- **Sandbox git lock files.** In this particular working environment,
  `.git/index.lock`/`.git/HEAD.lock`/`.git/refs/heads/main.lock`
  intermittently can't be removed with a plain `rm` (FUSE mount quirk,
  "Operation not permitted"). Workaround used throughout this session:
  stage with a separate `GIT_INDEX_FILE`, then `git write-tree` +
  `git commit-tree` + overwrite `.git/refs/heads/main` directly via
  Python, rather than `git add`/`git commit`. A harmless empty
  `testfile456` file in the repo root couldn't be deleted for the same
  reason and is excluded from every commit via pathspec
  (`':!testfile456'`).
- **Every date/time display must take the event's timezone.** If you
  add a new place that shows a date or time, use `formatEventDate`/
  `formatEventTime` from `lib/timezone.ts` with `event.timezone` — not
  `date-fns`'s bare `format()`, which renders in the server's local
  zone (UTC on Netlify), and not a hardcoded IST assumption.
- **Log out with `signOut({ scope: "local" })`.** Supabase's default is
  `global`: it ends every session of the account, including the one Claude
  holds for the Event Mailer connector, so a plain `signOut()` disconnects
  it. Only deleting an account signs out everywhere (`tests/logout-scope.cjs`).
- **MIME-type acceptance lists exist in two places for uploads**
  (`types/memory.ts` and the Storage bucket's own
  `allowed_mime_types`) — changing one without the other means uploads
  that pass application validation still get rejected by Storage, or
  vice versa.
- **Never trust a client-supplied id in a token-gated Server Action.**
  Always re-resolve from the token first (`getInviteeByToken`,
  `getEventByEventDayToken`, `getGameByShareToken`, etc.) — this is the
  load-bearing security property of the whole "no login for guests"
  model.

## Known pending / paused work

- **Workshop QR: check-in + session attendance** — scoped as part of
  a broader "AI QR Experience Engine" concept but never started; no
  strong preference was given on priority.
- **10+ new event templates across occasions** (weddings, retirement,
  baby showers, etc.) — explicitly paused, not resumed.
- **AI Avatar credits/billing system** — a per-client credit/payment
  system for AI Avatar usage was explored and explicitly declined
  ("keep it as is right now") — it's capped by the daily message limit
  only, no billing layer.
- **Custom domain auto-routing** — see README.md's "Custom Domains"
  section; today this is manual per-client Netlify config, not
  `Host`-header-based routing.
- **Marketplace/Planner/Games documentation** — these three areas are
  functional in the codebase but far less documented in prose (here or
  in README.md) than the core event/admin experience; read the actual
  `services/*.ts` and `types/*.ts` files for these before making
  assumptions about exact behavior.
