import localFont from "next/font/local";

// Maharashtrian Tradition's type (maharashtrian-v6.tsx): Playfair Display with its italic for names
// and headings, Gotu for the ceremonial lines and Mukta for running text. Self-hosted like
// lib/fonts.ts; only this design uses them.

export const maharashtrianPlayfair = localFont({
  src: [
    { path: "../../lib/font-files/playfair-display-400.woff2", weight: "400" },
    { path: "../../lib/font-files/playfair-display-500.woff2", weight: "500" },
    { path: "../../lib/font-files/playfair-display-italic-variable.woff2", weight: "400 500", style: "italic" },
  ],
  variable: "--font-mh-playfair",
  display: "swap",
  preload: false,
});

export const maharashtrianGotu = localFont({
  src: [{ path: "../../lib/font-files/gotu-400.woff2", weight: "400" }],
  variable: "--font-mh-gotu",
  display: "swap",
  preload: false,
});

export const maharashtrianMukta = localFont({
  src: [
    { path: "../../lib/font-files/mukta-300.woff2", weight: "300" },
    { path: "../../lib/font-files/mukta-400.woff2", weight: "400" },
    { path: "../../lib/font-files/mukta-500.woff2", weight: "500" },
  ],
  variable: "--font-mh-mukta",
  display: "swap",
  preload: false,
});

export const maharashtrianFontVariables = [maharashtrianPlayfair, maharashtrianGotu, maharashtrianMukta].map((font) => font.variable).join(" ");
