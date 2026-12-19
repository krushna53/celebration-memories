import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Building blocks for new EveryMoment platform pages, in the logo's colours:
 * indigo #4F46E5, coral #FF6B57, navy #272257 (+ ink #1E1B4B, cream #FDF6EC).
 * They use the fixed brand-* colours (app/globals.css), which event
 * templates never override, so a page built from these always matches
 * the EveryMoment brand. The rules for using them are in the page-branding
 * skill (.claude/skills/page-branding/SKILL.md).
 *
 * Typical page:
 *   <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin transparentUntilScroll>
 *     <BrandHero eyebrow="Samples" title="Wedding websites" highlight="couples love" intro="…">
 *       <BrandButton href="/start">Create yours</BrandButton>
 *     </BrandHero>
 *     <BrandSection tone="cream"> … <BrandCard>…</BrandCard> … </BrandSection>
 *   </SiteShell>
 */

/** Dark navy opening band with a soft indigo/coral glow. Sits under the fixed nav (use SiteShell's transparentUntilScroll). */
export function BrandHero({
  eyebrow,
  title,
  highlight,
  intro,
  children,
  className,
}: {
  eyebrow?: string;
  title: string;
  /** Words shown after the title in the indigo→coral gradient. */
  highlight?: string;
  intro?: React.ReactNode;
  /** Buttons or other actions under the intro. */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("relative isolate overflow-hidden bg-brand-navy pb-20 pt-32 sm:pb-28 sm:pt-40", className)}>
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-32 -z-10 h-96 w-96 rounded-full bg-brand-indigo/40 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-24 -z-10 h-96 w-96 rounded-full bg-brand-coral/25 blur-3xl" />
      <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
        {eyebrow ? <p className="text-xs font-semibold uppercase tracking-[0.3em] text-brand-coral">{eyebrow}</p> : null}
        <h1 className="mt-4 font-display text-4xl leading-tight text-white sm:text-5xl">
          {title}
          {highlight ? (
            <>
              {" "}
              <span className="text-brand-gradient">{highlight}</span>
            </>
          ) : null}
        </h1>
        {intro ? <div className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-white/75">{intro}</div> : null}
        {children ? <div className="mt-8 flex flex-wrap items-center justify-center gap-3">{children}</div> : null}
      </div>
    </section>
  );
}

const SECTION_TONES = {
  light: "bg-white text-brand-ink",
  cream: "bg-brand-cream text-brand-ink",
  dark: "bg-brand-navy text-white",
} as const;

/** A full-width band of page content. Alternate light/cream; use dark sparingly (e.g. a closing call to action). */
export function BrandSection({
  tone = "light",
  eyebrow,
  title,
  intro,
  children,
  className,
}: {
  tone?: keyof typeof SECTION_TONES;
  eyebrow?: string;
  title?: string;
  intro?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const dark = tone === "dark";
  return (
    <section className={cn("py-16 sm:py-24", SECTION_TONES[tone], className)}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {eyebrow || title || intro ? (
          <div className="mx-auto mb-12 max-w-2xl text-center">
            {eyebrow ? (
              <p className={cn("text-xs font-semibold uppercase tracking-[0.3em]", dark ? "text-brand-coral" : "text-brand-indigo")}>{eyebrow}</p>
            ) : null}
            {title ? <h2 className="mt-3 font-display text-3xl sm:text-4xl">{title}</h2> : null}
            <BrandDivider className="mx-auto mt-5" />
            {intro ? <div className={cn("mt-5 text-base leading-relaxed", dark ? "text-white/75" : "text-brand-ink/70")}>{intro}</div> : null}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}

/** White card with a thin indigo edge that lifts on hover. */
export function BrandCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-brand-indigo/15 bg-white p-6 text-brand-ink shadow-sm transition-shadow duration-300 hover:shadow-md hover:shadow-brand-indigo/10",
        className,
      )}
    >
      {children}
    </div>
  );
}

const BUTTON_VARIANTS = {
  /** Coral with dark text: the main call to action (same as the site's primary button). */
  primary: "bg-brand-coral text-brand-ink hover:brightness-110 shadow-sm hover:shadow-md",
  /** Indigo with white text: a strong secondary action on light backgrounds. */
  secondary: "bg-brand-indigo text-white hover:brightness-110 shadow-sm hover:shadow-md",
  /** Outline that works on both light and dark backgrounds. */
  outline: "border border-current bg-transparent hover:bg-brand-indigo/10",
} as const;

/** A link styled as a pill button. Use one primary per view. */
export function BrandButton({
  href,
  children,
  variant = "primary",
  className,
}: {
  href: string;
  children: React.ReactNode;
  variant?: keyof typeof BUTTON_VARIANTS;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold tracking-wide transition duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-indigo focus-visible:ring-offset-2",
        BUTTON_VARIANTS[variant],
        className,
      )}
    >
      {children}
    </Link>
  );
}

/** Short indigo→coral line under headings, echoing the logo ring. */
export function BrandDivider({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("h-1 w-16 rounded-full bg-brand-gradient", className)} />;
}
