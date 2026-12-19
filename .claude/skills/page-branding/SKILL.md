---
name: page-branding
description: Use whenever a new EveryMoment platform page is created or restyled (marketing, samples, feature, pricing-style pages). Asks the user for each section's content, then builds the whole page in the EveryMoment logo colours (indigo, coral, navy) with the shared brand building blocks.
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

## Content comes from the user

Never make up the page's text. The words on the page are the user's.
Collect them **one section at a time**, as a short conversation, before
writing any code:

1. **Agree the sections.** Based on what the page is for, propose a short
   list, for example:
   1. Hero (top band)
   2. How it works (3 cards)
   3. Samples / features
   4. Closing call to action

   Ask the user to confirm, remove, add or reorder. Wait for their answer.
2. **Then ask about ONE section per message, in order, starting with the
   hero.** Ask only that section's questions, then stop and wait for the
   answer before moving to the next section. Never ask about two sections
   in one message.
   - **Hero**: the small label above the title (eyebrow), the title, any
     words to highlight in the gradient, one or two lines of intro, and
     the button text + where each button goes.
   - **A content section**: its heading, a short intro (optional), and its
     items, e.g. for cards how many, and a title + one line for each; any
     images (path or link). If it has a few clear choices (light / cream
     background, 3 or 4 cards), offer them as options to pick.
   - **Closing**: heading, one line, button text + link.
   - **Last question**: the page title and description for Google and
     share previews (or "use the hero").
3. After each answer, repeat back in one or two lines what you'll put in
   that section, then ask the next section's questions in the same message.
   If the user wants to change an earlier section, update it and carry on.
4. Use their words as given: fix only spelling and obvious typos, and keep
   their language (English or Hinglish).
5. If they leave something blank or say "you write it", draft just that
   part, show it, and move on only after they OK it.
6. **Build only after the last section is answered.** Show a one-screen
   summary of all sections first and wait for "ok" / "build it".
7. Put all the page's text in one `content` object at the top of the
   feature component (`const content = { hero: {...}, sections: [...] }`),
   so it's easy to change later without touching the layout.

When the user asks to change text on an existing page, edit that
`content` object. Don't rebuild the page.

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
6. **No invented copy.** Every heading, paragraph, button label and card
   comes from the user (see "Content comes from the user").
7. **Not for event pages.** A couple's or host's event page keeps its
   chosen template theme. This skill is for EveryMoment's own platform
   pages only.

## Check before finishing

```
grep -nE "(bg|text|border|from|to|via)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|violet|purple|fuchsia|pink|rose)-[0-9]" app/<route> features/<feature> -r
grep -nE "#[0-9a-fA-F]{6}" app/<route> features/<feature> -r
```

Both should print nothing for the new page. Then open it at 390px and
1280px wide and check the hero, buttons and cards look right.
