import type { Metadata } from "next";

// The switch lives with the page-logo skill so Claude and the site read the same value.
import config from "@/.claude/skills/page-logo/config.json";

/** true (default): every page shows the EveryMoment orange-indigo logo. false: pages that have their own random logo show it. */
export const LOGO_LOCKED = config.lockLogo !== false;

export const EVERYMOMENT_LOGO = "/brand/everymoment-logo-icon.svg";

/** Header logo for a page with its own random logo (public/brand/pages/<page>.svg). Pass to SiteShell's logoSrc. */
export function pageLogoSrc(page: string): string {
  return LOGO_LOCKED ? EVERYMOMENT_LOGO : `/brand/pages/${page}.svg`;
}

/** Tab icon for the same page. Put in the page's metadata as `icons`; undefined keeps app/icon.svg. */
export function pageLogoIcons(page: string): Metadata["icons"] {
  return LOGO_LOCKED ? undefined : { icon: `/brand/pages/${page}.svg` };
}
