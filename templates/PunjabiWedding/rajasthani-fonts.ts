import localFont from "next/font/local";

// Royal Rajasthani's type (rajasthani-v6.tsx): Cinzel labels, Cormorant Garamond with its real
// italic, and Jost for small print. Self-hosted like lib/fonts.ts; only this design uses them.

export const rajasthaniCinzel = localFont({
  src: [{ path: "../../lib/font-files/cinzel-variable.woff2", weight: "400 500" }],
  variable: "--font-rr-cinzel",
  display: "swap",
  preload: false,
});

export const rajasthaniSerif = localFont({
  src: [
    { path: "../../lib/font-files/cormorant-garamond-400.woff2", weight: "400" },
    { path: "../../lib/font-files/cormorant-garamond-500.woff2", weight: "500" },
    { path: "../../lib/font-files/cormorant-garamond-600.woff2", weight: "600" },
    { path: "../../lib/font-files/cormorant-garamond-italic-variable.woff2", weight: "400 600", style: "italic" },
  ],
  variable: "--font-rr-serif",
  display: "swap",
  preload: false,
});

export const rajasthaniJost = localFont({
  src: [{ path: "../../lib/font-files/jost-variable.woff2", weight: "300 500" }],
  variable: "--font-rr-jost",
  display: "swap",
  preload: false,
});

export const rajasthaniFontVariables = [rajasthaniCinzel, rajasthaniSerif, rajasthaniJost].map((font) => font.variable).join(" ");
