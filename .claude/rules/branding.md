# Branding

- Every EveryMoment page uses the same logo: the indigo (#4F46E5) to
  orange (#FF6B57) ring with an orange dot (`app/icon.svg`,
  `public/brand/everymoment-logo-icon.svg`).
- When creating or porting a page, follow the `page-logo` skill
  (`.claude/skills/page-logo/SKILL.md`, run it with `/new-page`). Its `config.json` switch
  (`lockLogo`) decides between the EveryMoment logo and a random one.
- Don't add `icon.*` / `favicon.*` files inside route folders. A page's
  own logo always goes through `lib/page-logo.ts` so the switch can turn
  it on and off live.
