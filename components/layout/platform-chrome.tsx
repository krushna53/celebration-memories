"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";

/**
 * An event page without EveryMoment's own header, footer, chat bubble or
 * "Install the app" prompt (events.hide_platform_branding). EventLandingPage
 * wraps the template in PlatformChromeProvider, so every template's SiteShell
 * chrome hides through context without each template passing a prop.
 */
const HiddenContext = createContext(false);

// The install banner is mounted in the root layout, outside the event page's tree, so it hears through this store.
let suppressors = 0;
const listeners = new Set<() => void>();
function changeSuppressors(delta: number) {
  suppressors += delta;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True while an event page that hides the platform's chrome is on screen. */
export function useInstallBannerSuppressed(): boolean {
  return useSyncExternalStore(subscribe, () => suppressors > 0, () => false);
}

export function PlatformChromeProvider({ hidden, children }: { hidden: boolean; children: React.ReactNode }) {
  useEffect(() => {
    if (!hidden) return;
    changeSuppressors(1);
    return () => changeSuppressors(-1);
  }, [hidden]);
  return <HiddenContext.Provider value={hidden}>{children}</HiddenContext.Provider>;
}

/** Event pages never show the site's header or footer (the chat bubble still follows hide_platform_branding). */
const HeaderFooterHiddenContext = createContext(false);

/** Wraps every event page (app/events/[slug]/layout.tsx, EventLandingPage): no site header or footer. */
export function EventPageChrome({ children }: { children: React.ReactNode }) {
  return <HeaderFooterHiddenContext.Provider value>{children}</HeaderFooterHiddenContext.Provider>;
}

/**
 * Renders a piece of the site's chrome (header, footer, chat) unless the event page hides it.
 * `headerOrFooter`: also hidden on every event page (EventPageChrome).
 */
export function PlatformChrome({ children, headerOrFooter = false }: { children: React.ReactNode; headerOrFooter?: boolean }) {
  const hidden = useContext(HiddenContext);
  const headerFooterHidden = useContext(HeaderFooterHiddenContext);
  return hidden || (headerOrFooter && headerFooterHidden) ? null : children;
}
