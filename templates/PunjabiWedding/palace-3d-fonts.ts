import localFont from "next/font/local";

// The names and the small print on Royal Palace 3D's card (palace-3d-scene.ts). Only this opening uses them.

export const palaceScript = localFont({
  src: [{ path: "../../lib/font-files/pinyon-script-400.woff2", weight: "400" }],
  variable: "--font-p3d-script",
  display: "swap",
  preload: false,
});

export const palaceSerif = localFont({
  src: [
    { path: "../../lib/font-files/cormorant-garamond-500.woff2", weight: "500" },
    { path: "../../lib/font-files/cormorant-garamond-600.woff2", weight: "600" },
  ],
  variable: "--font-p3d-serif",
  display: "swap",
  preload: false,
});
