import localFont from "next/font/local";

import { rajasthaniJost, rajasthaniSerif } from "./rajasthani-fonts";

// Christian Elegance's type (christian-v4.tsx): Cormorant Garamond with its italic, Jost small
// caps and Pinyon Script. The first two are the same self-hosted files Royal Rajasthani uses.

export const christianScript = localFont({
  src: [{ path: "../../lib/font-files/pinyon-script-400.woff2", weight: "400" }],
  variable: "--font-ce-script",
  display: "swap",
  preload: false,
});

export const christianFontVariables = [rajasthaniSerif, rajasthaniJost, christianScript].map((font) => font.variable).join(" ");
