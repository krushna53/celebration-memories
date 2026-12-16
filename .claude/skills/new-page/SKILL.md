---
name: new-page
description: Create a new page in EveryMoment with the right logo and brand colours, asking the user for each section's content one section at a time, then offer to share it. Use when the user runs /new-page or asks to create a new page or route.
argument-hint: <route, e.g. /wedding/gallery> <what the page is for>
---

Create a new page at: $ARGUMENTS

1. **Ask for the content first, one section at a time. Don't invent page
   text.** Before writing any code, follow "Content comes from the user"
   in the `page-branding` skill (`.claude/skills/page-branding/SKILL.md`):
   agree the sections, then ask about the hero, wait for the answer, then
   the next section, and so on. Build only after the last section is
   answered and the user OKs the summary.
2. Follow the conventions in the project CLAUDE.md (feature folder under
   `features/`, thin route file under `app/`, `SiteShell` for public pages).
   Give the page its own `metadata` title and description (from the
   user's content), so share previews and screenshots describe it properly.
3. Style the whole page with the `page-branding` skill: build it from the
   brand blocks in `components/brand/brand-page.tsx` and use only the
   EveryMoment logo colours.
4. Use the `page-logo` skill (`.claude/skills/page-logo/SKILL.md`) for the
   logo and tab icon. Read its `config.json` first and tell the user which
   mode was used (EveryMoment logo or random logo).
5. Run the "Check before finishing" commands of both skills.
6. Offer to share it. End by telling the user that once the page is live on
   everymoment.in (merged and deployed), they can say "share
   https://everymoment.in<route> on LinkedIn". Claude then takes a
   screenshot of the page's first screen, proposes a caption, and posts
   only after they confirm. Don't share a page that isn't deployed yet: the
   screenshot would show the live site's 404 page.
