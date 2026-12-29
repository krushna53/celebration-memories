"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu, X } from "lucide-react";

import { ACTIVE_EVENT, NAV_LINKS, SITE_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { NavbarAuthStatus } from "@/features/auth/navbar-auth-status";
import { AppTabBar, useIsInstalledApp } from "@/components/layout/app-tab-bar";
import { supabaseBrowser } from "@/lib/supabase/client";

/**
 * Sticky, translucent site navigation. Collapses into a slide-down sheet
 * on mobile. Purely presentational — all anchors point at in-page
 * sections that later phases will populate.
 */
interface NavLink {
  label: string;
  href: string;
  /** Shows a small "New" badge beside the link. */
  isNew?: boolean;
  /** Makes this a dropdown of these links on desktop, and a small group in the mobile menu. */
  children?: readonly { label: string; href: string }[];
}

/** Links to another site (e.g. WhatsApp) open in a new tab. */
const externalLinkProps = (href: string) => (/^https?:\/\//.test(href) ? { target: "_blank", rel: "noopener noreferrer" } : {});

const desktopLinkClass = "whitespace-nowrap text-sm tracking-wide text-ivory-100/85 transition-luxury duration-300 hover:text-gold-300";
const mobileLinkClass = "flex min-h-12 w-full items-center py-3 text-base text-ivory-100/90 hover:text-gold-300 active:text-gold-300";

/** Opens on hover (mouse), click or tap; closes on Escape, a click elsewhere, tabbing away, the mouse leaving, or following a link. */
function NavDropdown({ label, links, isNew }: { label: string; links: readonly { label: string; href: string }[]; isNew?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={cn(desktopLinkClass, "flex items-center gap-1", isNew && "relative")}
      >
        {label}
        <ChevronDown size={14} aria-hidden="true" className={cn("transition-transform duration-300", open && "rotate-180")} />
        {isNew ? <NewBadge className="absolute -top-4 right-3" /> : null}
      </button>
      <ul
        id={panelId}
        hidden={!open}
        className="absolute left-0 top-full mt-3 min-w-52 rounded-xl before:absolute before:inset-x-0 before:-top-3 before:h-3 before:content-[''] border border-ivory-100/15 bg-navy-950 p-2 shadow-xl"
      >
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              {...externalLinkProps(link.href)}
              onClick={() => setOpen(false)}
              className={cn(desktopLinkClass, "block rounded-lg px-3 py-2.5 hover:bg-ivory-100/5")}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NewBadge({ className }: { className?: string }) {
  return (
    <span className={cn("rounded-full bg-gold-300 px-1.5 text-[0.625rem] font-semibold uppercase leading-4 tracking-wide text-navy-950", className)}>
      New
    </span>
  );
}

interface NavbarProps {
  honoreeName?: string;
  /** Overrides the default in-page anchor links (#hero, #details, ...) — used by non-event pages like the platform homepage, whose sections don't match those anchor ids. */
  navLinks?: readonly NavLink[];
  /**
   * Shows sign-in state, e.g. on the platform homepage — a "Login" link
   * pointing at /login (the shared admin/business/forms sign-in page)
   * when signed out, or "Hi {email}" + Logout when a session already
   * exists (see features/auth/navbar-auth-status.tsx). Event pages
   * leave this off since a guest has no reason to see it — they only get
   * a "Dashboard" link, shown solely to a signed-in admin.
   */
  showLogin?: boolean;
  /**
   * Start transparent (with light text) and only pick up the dark,
   * blurred background once the page scrolls — looks great, but only
   * actually readable when there's a dark hero section directly behind
   * the nav at scroll position 0. Defaults to false (always the dark,
   * legible background) since most pages using this Navbar (RSVP,
   * Memories, the invite page, the events directory, the marketing
   * pages) open on a plain light background, not a hero — that mismatch
   * used to make the nav links nearly invisible on all of them. Only the
   * event homepage templates (templates/*\/index.tsx, which always start
   * with the shared dark HeroSection) and the platform marketing
   * homepage (which opens on its own bg-navy-950 section) opt into true.
   */
  transparentUntilScroll?: boolean;
  /**
   * Where the brand mark/name in the top-left goes. Defaults to "/" —
   * right for the platform homepage and every platform marketing page
   * (Pricing, Discover, Contact, ...). Event-scoped pages that aren't
   * the event's own one-page site (RSVP, invite, Memories, Event Day,
   * Big Screen Display, Games, Planner share) should pass the event's
   * own URL (e.g. `/events/${event.slug}`) here instead, so the brand
   * mark actually goes somewhere on those pages. Previously this was a
   * bare `<a href="#hero">`, which only ever worked on the one page
   * that actually has a `#hero` section (the event homepage itself) —
   * everywhere else, clicking the logo silently did nothing, reported
   * as "logo click doesn't work."
   */
  homeHref?: string;
}

export function Navbar({
  honoreeName = ACTIVE_EVENT.honoreeName,
  navLinks = NAV_LINKS,
  showLogin = false,
  transparentUntilScroll = false,
  homeHref = "/",
}: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const isOnHomeHref = pathname === homeHref;
  // The default links are same-page anchors (#details, #gallery, ...) that
  // only exist on the event homepage. On an event sub-page (Memories,
  // RSVP, invite, Event Day — the ones that pass the event's own
  // homeHref) a bare "#gallery" went nowhere, so point it back at the
  // event homepage's section instead.
  const resolveHref = (href: string) =>
    href.startsWith("#") && homeHref !== "/" && !isOnHomeHref ? `${homeHref}${href}` : href;
  // Installed app (PWA / Capacitor): phones get a bottom tab bar whose
  // Menu button replaces the top ☰ (see AppTabBar).
  const isApp = useIsInstalledApp();

  // Event pages (the default links): only list sections that are actually
  // on the page — ones the host hid in Event Settings, or that have no
  // content yet (e.g. an empty Timeline), render nothing, so their links
  // would go nowhere. Checked on the page itself, so it's the same for every
  // template. Off the event homepage (invite, RSVP pages) the sections
  // can't be seen from here, so the links stay as they are.
  const isEventNav = navLinks === NAV_LINKS;
  // Anchors point at this very page unless resolveHref sends them to a separate event homepage.
  const anchorsOnThisPage = homeHref === "/" || isOnHomeHref;
  const [presentIds, setPresentIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!isEventNav || !anchorsOnThisPage) {
      setPresentIds(null);
      return;
    }
    const anchorIds = navLinks.filter((l) => l.href.startsWith("#")).map((l) => l.href.slice(1));
    const check = () => setPresentIds(new Set(anchorIds.filter((id) => document.getElementById(id))));
    check();
    // Some sections stream in after the first paint — keep checking briefly.
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    const stop = window.setTimeout(() => observer.disconnect(), 10_000);
    return () => {
      observer.disconnect();
      window.clearTimeout(stop);
    };
  }, [isEventNav, anchorsOnThisPage, navLinks, pathname]);

  // "Build RSVP / Form" is a platform tool, not part of the event — only for signed-in users on event pages.
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    if (!isEventNav) return;
    supabaseBrowser()
      .auth.getSession()
      .then(({ data }) => setSignedIn(Boolean(data.session)))
      .catch(() => setSignedIn(false));
  }, [isEventNav]);

  const visibleLinks = isEventNav
    ? navLinks.filter((link) =>
        link.href.startsWith("#") ? (presentIds ? presentIds.has(link.href.slice(1)) : true) : signedIn,
      )
    : navLinks;

  // Close the menu after any navigation (bottom-tab taps included).
  useEffect(() => setOpen(false), [pathname]);

  function handleBrandClick(e: React.MouseEvent<HTMLAnchorElement>) {
    // Already on the page the brand mark points to (e.g. the event's
    // own homepage, or the platform homepage) — scroll smoothly to top
    // instead of a no-op same-URL navigation.
    if (isOnHomeHref) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  useEffect(() => {
    if (!transparentUntilScroll) return;
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [transparentUntilScroll]);

  const showSolidBackground = !transparentUntilScroll || scrolled;

  // Where the inline desktop links take over from the ☰ sheet. A long
  // link list (the platform pages' 7 links + sign-in state, or an
  // event's 7 section anchors) doesn't fit beside the brand until ~1280px
  // — switching at md (768px) squeezed the brand ("EveryMome…"), wrapped
  // labels onto two lines, and pushed "Hi {email}" off the edge. Short
  // lists (share pages' single link) keep the md switch. Static class
  // strings on purpose so Tailwind's scanner picks them up.
  const wideNav = visibleLinks.length + (showLogin ? 1 : 0) > 3;
  const desktopOnly = wideNav ? "hidden xl:flex" : "hidden md:flex";
  const mobileOnly = wideNav ? "xl:hidden" : "md:hidden";
  // the platform menu: closer together, so Login still fits on a 1280px screen
  const longNav = visibleLinks.length > 8;

  return (
    <>
      <header
        data-site-header
        className={cn(
          "surface-feature fixed inset-x-0 top-0 z-50 transition-luxury duration-500",
          showSolidBackground
            ? "bg-navy-950/80 backdrop-blur-md shadow-[0_1px_0_0_rgba(201,162,39,0.25)]"
            : "bg-transparent",
        )}
      >
        <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 text-ivory-50 sm:px-6 sm:py-4 lg:px-8">
          <Link
            href={homeHref}
            onClick={handleBrandClick}
            className={cn(
              "flex min-w-0 items-center gap-2 font-display text-base tracking-wide text-gold-300 sm:text-lg",
              // the platform logo never gets squeezed out by a long link list
              honoreeName === SITE_NAME && "shrink-0",
            )}
          >
            {/*
            The brand mark only ever shows on platform-level pages
            (marketing site, pricing, roles, discover...), which all
            pass honoreeName={SITE_NAME} — never on a guest's personal
            event page, where honoreeName is that event's own honoree
            and showing the EveryMoment logo there would wrongly brand
            someone else's event as the platform itself.
          */}
            {honoreeName === SITE_NAME ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src="/brand/everymoment-logo-icon.svg" alt="" aria-hidden="true" className="h-7 w-7 shrink-0" />
            ) : null}
            <span className="truncate">{honoreeName}</span>
          </Link>

          <ul className={cn("shrink-0 items-center", longNav ? "gap-3 min-[1340px]:gap-3.5" : "gap-6", desktopOnly)}>
            {visibleLinks.map((link) => (
              <li key={link.href}>
                {link.children ? (
                  <NavDropdown label={link.label} links={link.children} isNew={link.isNew} />
                ) : (
                  <Link href={resolveHref(link.href)} className={cn(desktopLinkClass, longNav && "tracking-normal", link.isNew && "relative")}>
                    {link.label}
                    {/* above the label, so it takes no room in the row */}
                    {link.isNew ? <>{" "}<NewBadge className="absolute -top-4 right-0" /></> : null}
                  </Link>
                )}
              </li>
            ))}
            {showLogin ? (
              <li className={cn("flex items-center gap-2 border-l border-ivory-100/15", longNav ? "pl-3.5" : "pl-6")}>
                <NavbarAuthStatus variant="desktop" />
              </li>
            ) : (
              <li className="flex items-center empty:hidden">
                <NavbarAuthStatus variant="desktop" adminLinkOnly />
              </li>
            )}
          </ul>

          <button
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            className={cn(
              "tap-target -mr-2 flex shrink-0 items-center justify-center text-ivory-50",
              mobileOnly,
              isApp && "max-md:hidden",
            )}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </nav>

        <div
          className={cn(
            "transition-luxury duration-500",
            mobileOnly,
            // Scrolls instead of clipping — a fixed max-h used to cut the
            // Login/Logout rows off the bottom once enough links were added.
            open
              ? isApp
                ? "max-h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] overflow-y-auto md:max-h-[calc(100dvh-4rem)]"
                : "max-h-[calc(100dvh-4rem)] overflow-y-auto"
              : "max-h-0 overflow-hidden",
          )}
        >
          <ul className="flex flex-col divide-y divide-ivory-100/10 bg-navy-950/95 px-4 pb-4 sm:px-6 sm:pb-6">
            {visibleLinks.map((link) => (
              <li key={link.href}>
                {link.children ? (
                  <div className="py-3">
                    <p className="text-xs uppercase tracking-[0.2em] text-ivory-100/60">{link.label}</p>
                    <ul className="pl-3">
                      {link.children.map((child) => (
                        <li key={child.href}>
                          <Link href={child.href} {...externalLinkProps(child.href)} onClick={() => setOpen(false)} className={mobileLinkClass}>
                            {child.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <Link href={resolveHref(link.href)} onClick={() => setOpen(false)} className={mobileLinkClass}>
                    {link.label}
                    {link.isNew ? <>{" "}<NewBadge className="ml-2" /></> : null}
                  </Link>
                )}
              </li>
            ))}
            {showLogin ? (
              <li className="flex flex-col items-stretch pt-2">
                <NavbarAuthStatus variant="mobile" onNavigate={() => setOpen(false)} />
              </li>
            ) : (
              <li className="flex flex-col items-stretch pt-3 empty:hidden">
                <NavbarAuthStatus variant="mobile" adminLinkOnly onNavigate={() => setOpen(false)} />
              </li>
            )}
          </ul>
        </div>
      </header>
      <AppTabBar
        isApp={isApp}
        homeHref={homeHref}
        navLinks={visibleLinks.map((link) => ({ ...link, href: resolveHref(link.href) }))}
        showDashboard={showLogin}
        menuOpen={open}
        onToggleMenu={() => setOpen((v) => !v)}
      />
    </>
  );
}
