---
name: new-page
description: Create a new page in EveryMoment with the right logo and brand colours, then offer to share it. Use when the user runs /new-page or asks to create a new page or route.
argument-hint: <route, e.g. /wedding/gallery> <what the page is for>
---

Create a new page at: $ARGUMENTS

1. Follow the conventions in the project CLAUDE.md (feature folder under
   `features/`, thin route file under `app/`, `SiteShell` for public pages).
   Give the page its own `metadata` title and description, so share
   previews and screenshots describe it properly.
2. Style the whole page with the `page-branding` skill
   (`.claude/skills/page-branding/SKILL.md`): build it from the brand
   blocks in `components/brand/brand-page.tsx` and use only the EveryMoment
   logo colours.
3. Use the `page-logo` skill (`.claude/skills/page-logo/SKILL.md`) for the
   logo and tab icon. Read its `config.json` first and tell the user which
   mode was used (EveryMoment logo or random logo).
4. Run the "Check before finishing" commands of both skills.
5. Offer to share it. End by telling the user that once the page is live on
   everymoment.in (merged and deployed), they can say "share
   https://everymoment.in<route> on LinkedIn". The social-share connector
   (`docs/social-share-connector.md`) then takes a full-page screenshot,
   proposes a caption, and posts only after they confirm. Don't share a
   page that isn't deployed yet: the screenshot would show the live site's
   404 page.
