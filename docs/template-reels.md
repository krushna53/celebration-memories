# Template showcase reels

`/admin/template-reels` (owner only). Approve a wedding design and two vertical reels are made from its real page: one on a laptop, one on a phone in someone's hands. Nothing is posted without your approval.

## How it works

1. **Approve a design** (Designs tab). This saves a version (a copy of its catalogue entry and sample couple) and queues both reels. The design itself is never changed.
2. **The reel maker** (`scripts/template-reels/worker.mjs`) opens the live design page, screenshots its sections, films it frame by frame, places it on the device's screen, adds words, voice, music and cover, checks the result, and uploads it for review.
3. **Watch, edit or remake.** Every edit is a new take. Older takes and versions stay.
4. **Approve and schedule.** The reel becomes an approved Instagram post in the AI Marketing Manager, which sends it to Buffer. If the Marketing Manager is paused, it waits.

A design shows "Changed" when its catalogue entry or sample couple changed. A change only in its code or artwork is not noticed: use "Make a new version".

There is no separate "template factory" in this codebase; the designs come from `features/weddings/preview-catalog.ts`. A future factory only has to insert a row in `template_reel_versions`: the database queues both reels.

## Going live

1. Apply `20261228130000_marketing_manager.sql`, then `20261228160000_template_reels.sql`.
2. Deploy the site.
3. On the machine that makes reels (needs Google Chrome, ffmpeg, Node 24 and `npm install` in `scripts/template-reels`):

```bash
node --env-file=.env.local scripts/template-reels/worker.mjs --watch
```

It is not a Netlify or Supabase function: it needs a browser and a few minutes per reel.

| Key (reel maker only) | For |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | The queue and storage |
| `ELEVENLABS_API_KEY` or `OPENAI_API_KEY` | Voiceover, when switched on |
| `RUNWAYML_API_SECRET`, `KLING_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY` | Moving AI clips, when that provider is chosen |

Try a design without a database or any spending: `REEL_NAMES=Aishwarya,Vikram node worker.mjs --try royal-rajasthani phone` writes to `scripts/template-reels/output`.

## Money

Off by default: our own photos, subtitles only, ₹0 budget. Each paid clip or voice line is recorded before it is bought and refused above the monthly budget. The same clip or line is never bought twice on the same machine (`scripts/template-reels/.cache`).

AI clips only bring our green-screen photo to life in the first two scenes. The website is placed on the screen afterwards, so AI never draws it. Prices are in `lib/template-reels/providers.ts`; Veo's is unconfirmed.

## What is checked

Automatic: the finished video's screen matches the real page, names and year on every layout, screen shape, words clear of Instagram's buttons, sound, voice timing, format and length. **Not automatic:** natural hands, AI flaws and taste. You confirm those when approving.

## Adding a person or place

Put an 864×1536 photo with a plain green device screen in `scripts/template-reels/plates/<key>.jpg`, add it to `REEL_PLATES` (`lib/template-reels/storyboard.ts`), `SHAPE` (`plates.mjs`) and `ZOOM` (`render.mjs`). New reels rotate through all of them.

## Tests

`node --test tests/template-reels.mjs tests/marketing-manager.cjs` and `node tests/template-reels-db.mjs` (needs `@electric-sql/pglite`).
