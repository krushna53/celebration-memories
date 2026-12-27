import type { Metadata, Viewport } from "next";

import {
  playfair,
  poppins,
  dancingScript,
  baloo2,
  bebasNeue,
  inter,
  righteous,
  ebGaramond,
  cormorantGaramond,
  quicksand,
} from "@/lib/fonts";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { CookieConsent } from "@/features/analytics/cookie-consent";
import { ServiceWorkerRegister } from "@/features/pwa/service-worker-register";
import { ChunkErrorReload } from "@/features/pwa/chunk-error-reload";
import { TopProgressBar } from "@/components/layout/top-progress-bar";
import { ConciergeHelpBanner } from "@/features/concierge/concierge-help-banner";
import { MediaProtection } from "@/components/media/media-protection";

import "./globals.css";

/**
 * Platform-generic defaults only — deliberately NOT tied to any one
 * client's event (previously hardcoded to ACTIVE_EVENT / "Mahesh J.
 * Shah", which leaked that client's name and details into the <title>
 * and Open Graph tags of every route that doesn't set its own metadata,
 * including the platform homepage). Every event page already generates
 * its own per-event metadata (see app/events/[slug]/page.tsx's
 * generateMetadata) which fully overrides this; this is purely the
 * fallback for platform-level routes like /, /events, /roles, /contact.
 */
export const metadata: Metadata = {
  title: `${SITE_NAME} — Digital Invitations & Guest Memories`,
  description:
    "A premium, mobile-first invitation platform for birthdays, weddings, anniversaries, memorials, and more — unique guest links, live RSVP, and a shared wall of photos, videos, and messages.",
  metadataBase: new URL(SITE_URL),
  // "./" resolves to the page's own path, so every page names one address for
  // itself and ?ref=/utm_ copies of a link don't compete with it in search.
  alternates: { canonical: "./" },
  // Ownership codes from Google Search Console / Bing Webmaster Tools; no tag when unset.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
  openGraph: {
    title: SITE_NAME,
    description: "Premium digital invitations and shared guest memories for any celebration.",
    type: "website",
  },
  // manifest.webmanifest itself comes from app/manifest.ts's file
  // convention (auto-linked, no <link> tag needed here). appleWebApp
  // is the separate iOS-specific bit Chrome/Android's manifest doesn't
  // cover — without it, a guest/admin who "Add to Home Screen"s from
  // iOS Safari still gets the browser chrome (URL bar, tab switcher)
  // instead of a real standalone app window.
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: SITE_NAME,
  },
};

export const viewport: Viewport = {
  themeColor: "#272257",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${playfair.variable} ${poppins.variable} ${dancingScript.variable} ${baloo2.variable} ${bebasNeue.variable} ${inter.variable} ${righteous.variable} ${ebGaramond.variable} ${cormorantGaramond.variable} ${quicksand.variable}`}
    >
      <body className="antialiased">
        <TopProgressBar />
        <ConciergeHelpBanner />
        {children}
        <CookieConsent />
        <ServiceWorkerRegister />
        <ChunkErrorReload />
        <MediaProtection />
      </body>
    </html>
  );
}
