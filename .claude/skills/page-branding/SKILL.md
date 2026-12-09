---
name: page-branding
description: Use whenever a new EveryMoment platform page is created or restyled (marketing, samples, feature, pricing-style pages). Makes the whole page use the EveryMoment logo colours (indigo, coral, navy) through the shared brand building blocks.
---

# Page branding

Every new EveryMoment page uses the three colours of the logo:

| Colour | Hex | Tailwind name | Use it for |
|---|---|---|---|
| Indigo | `#4F46E5` | `brand-indigo` | Links, small headings/eyebrows on light backgrounds, secondary buttons, focus rings |
| Coral | `#FF6B57` | `brand-coral` | The main call-to-action button, eyebrows on dark backgrounds, small accents |
| Navy | `#272257` | `brand-navy` | Dark bands (hero, closing call to action) |

Supporting colours: `brand-ink` `#1E1B4B` (body text on light), `brand-cream`
`#FDF6EC` (soft background), white. The logo's indigo→coral blend is
`bg-brand-gradient` / `text-brand-gradient`.

These live in `app/globals.css`. Unlike the older `navy-*` / `gold-*`
names, event templates never change them, so use the `brand-*` names on
new platform pages.

## Build the page from the brand blocks

Import from `components/brand/brand-page.tsx`:

```tsx
import { BrandButton, BrandCard, BrandDivider, BrandHero, BrandSection } from "@/components/brand/brand-page";

<SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin transparentUntilScroll>
  <BrandHero eyebrow="Samples" title="Wedding websites" highlight="couples love" intro="…">
    <BrandButton href="/start">Create yours</BrandButton>
    <BrandButton href="/wedding/webpages" variant="outline" className="text-white">Browse samples</BrandButton>
  </BrandHero>
  <BrandSection tone="cream" eyebrow="How it works" title="…" intro="…">
    <div className="grid gap-6 sm:grid-cols-3"> <BrandCard>…</BrandCard> … </div>
  </BrandSection>
  <BrandSection tone="dark" title="Ready when you are"> … </BrandSection>
</SiteShell>
```

- **BrandHero**: the dark navy opening band with an indigo/coral glow.
  Use it with `transparentUntilScroll` on SiteShell. One per page, at the top.
- **BrandSection**: `tone="light" | "cream" | "dark"`. Alternate light
  and cream. Use dark only for the hero-like closing call to action.
- **BrandCard**: white card with a thin indigo edge.
- **BrandButton**: `primary` (coral, dark text) for the main action, one
  per view; `secondary` (indigo, white text); `outline`.
- **BrandDivider**: the short gradient line under headings.

## Rules

1. **Only brand colours.** No other Tailwind palette colours (`blue-500`,
   `purple-600`, `pink-*`, `gray-*` for colour accents, etc.) and no new
   hex values. Neutrals: white, `brand-ink` with opacity (`text-brand-ink/70`),
   `brand-cream`.
2. **Readable text.** Coral text only on dark backgrounds or at large
   heading size; on light backgrounds use indigo or ink. White text on
   coral is too faint, so coral buttons use dark text (BrandButton does this).
3. **Gradient sparingly.** At most one gradient highlight in a heading per
   section, plus dividers and small accents. Never as body text or a full
   section background.
4. **Fonts.** Headings `font-display` (Playfair), body text the default
   sans (Poppins). Don't add other fonts.
5. **Logo.** Leave it to SiteShell and the page-logo skill.
6. **Not for event pages.** A couple's or host's event page keeps its
   chosen template theme. This skill is for EveryMoment's own platform
   pages only.

## Check before finishing

```
grep -nE "(bg|text|border|from|to|via)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|violet|purple|fuchsia|pink|rose)-[0-9]" app/<route> features/<feature> -r
grep -nE "#[0-9a-fA-F]{6}" app/<route> features/<feature> -r
```

Both should print nothing for the new page. Then open it at 390px and
1280px wide and check the hero, buttons and cards look right.
