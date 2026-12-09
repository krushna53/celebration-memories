---
name: page-logo
description: Use whenever a new page or route is created in EveryMoment (app/**/page.tsx, page.jsx), or a page's logo, favicon or tab icon is touched. Keeps the EveryMoment orange-indigo logo on every page, or makes a random logo when lockLogo is false in config.json.
---

# Page logo

Every page in EveryMoment shows the same logo: the indigo-to-orange ring
with an orange dot. It appears in the browser tab and next to the
"EveryMoment" name in the header.

## The switch

`.claude/skills/page-logo/config.json` → `"lockLogo": true | false`.

The website reads this switch live through `lib/page-logo.ts`:

- `true` (default): every page shows the EveryMoment orange-indigo logo.
- `false`: pages that have their own random logo show it instead.

Flipping it changes all such pages on the next refresh. No page edits
are needed. Never hardcode a page's logo path. Always go through
`lib/page-logo.ts`, or the switch stops working for that page.

## The EveryMoment logo (source of truth)

| What | File |
|---|---|
| Tab icon (favicon) | `app/icon.svg` |
| Logo in header / page UI | `public/brand/everymoment-logo-icon.svg` |
| Logo with name | `public/brand/everymoment-logo-horizontal.svg`, `public/brand/everymoment-logo-stacked.svg` |
| iPhone home-screen icon | `app/apple-icon.tsx` |
| App install icons | `public/icon-192.png`, `public/icon-512.png` (via `app/manifest.ts`) |

Colours: indigo `#4F46E5` → orange `#FF6B57` (gradient, top-left to
bottom-right); dark background `#272257` / `#1e1b4b`.

Never edit these files while creating a page.

## Creating a page

1. **Never give a page a route-level icon file.** Do not add `icon.*`,
   `favicon.*` or `apple-icon.*` inside a route folder. A file like that
   always wins and ignores the switch.
2. **Use the shared header.** Wrap public pages in `SiteShell`
   (`components/layout/site-shell.tsx`); its navbar shows the logo.
   Admin pages get it from `app/admin/(dashboard)/layout.tsx`.
3. **Read the switch.**
   - `lockLogo: true` → nothing else to do. Don't set `metadata.icons`,
     don't pass `logoSrc`. The page shows the EveryMoment logo.
   - `lockLogo: false` → give the page its own random logo:
     ```
     node .claude/skills/page-logo/scripts/random-logo.mjs public/brand/pages/<page-name>.svg
     ```
     then wire it through the helper (both lines are needed):
     ```tsx
     import { pageLogoIcons, pageLogoSrc } from "@/lib/page-logo";

     export const metadata: Metadata = { ..., icons: pageLogoIcons("<page-name>") };

     <SiteShell honoreeName={SITE_NAME} logoSrc={pageLogoSrc("<page-name>")} ...>
     ```
     Tell the user the logo's colours, and that setting `lockLogo` to
     `true` brings back the EveryMoment logo without touching the page.
4. **If the page shows a logo anywhere else** (custom hero, card,
   footer), use `pageLogoSrc("<page-name>")` for pages with a random
   logo, otherwise `EVERYMOMENT_LOGO` from `lib/page-logo.ts`. Never draw
   a new logo, copy one from another project (for example the krushna-53
   invitation app), use an emoji or icon-library icon as the brand mark,
   or recolour the mark.
5. **When porting code from another project,** search the ported files
   for `logo`, `brand`, `icon.svg`, `favicon` and inline `<svg>` brand
   marks, and replace them as above.

Exception: an event's own content (a couple's monogram, an agency's
co-brand from `/admin/branding`) is not the platform logo. Leave it
alone.

## Removing a page's random logo for good

Delete `public/brand/pages/<page-name>.svg` and remove the
`pageLogoIcons` / `pageLogoSrc` lines from the page.

## Check before finishing

Run from the project root:

```
find app -name 'icon.*' -o -name 'favicon.*' -o -name 'apple-icon.*'
grep -rn "icons:" app --include=*.ts --include=*.tsx
```

The only results should be `app/icon.svg`, `app/apple-icon.tsx` and
`app/manifest.ts`, plus `icons: pageLogoIcons(...)` lines. Any other
icon file or hardcoded logo path under the new page bypasses the switch.
Remove it.
