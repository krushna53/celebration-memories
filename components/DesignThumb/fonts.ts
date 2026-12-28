import localFont from "next/font/local";

// The fonts of the mini-invites on the wedding designs list. Local files (Google Fonts, one script each), because
// builds never download from Google (lib/fonts.ts). Not preloaded: only this list uses them, so nothing else waits.

const gujarati = localFont({ src: "../../lib/font-files/noto-serif-gujarati-400.woff2", weight: "400", variable: "--font-gujarati", display: "swap", preload: false });
const bengali = localFont({ src: "../../lib/font-files/noto-serif-bengali-400.woff2", weight: "400", variable: "--font-bengali", display: "swap", preload: false });
const telugu = localFont({ src: "../../lib/font-files/noto-serif-telugu-400.woff2", weight: "400", variable: "--font-telugu", display: "swap", preload: false });
const devanagari = localFont({ src: "../../lib/font-files/tiro-devanagari-hindi-400.woff2", weight: "400", variable: "--font-devanagari", display: "swap", preload: false });
const cormorant = localFont({
  src: [
    { path: "../../lib/font-files/cormorant-garamond-500.woff2", weight: "500", style: "normal" },
    { path: "../../lib/font-files/cormorant-garamond-600.woff2", weight: "600", style: "normal" },
    { path: "../../lib/font-files/cormorant-garamond-italic-variable.woff2", weight: "300 700", style: "italic" },
  ],
  variable: "--font-cormorant",
  display: "swap",
  preload: false,
});

/** Put this class on an ancestor of every DesignThumb. */
export const designThumbFonts = [gujarati, bengali, telugu, devanagari, cormorant].map((font) => font.variable).join(" ");
