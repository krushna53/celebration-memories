/** Wedding designs share one event record and template. IDs already saved on events stay stable. */
export const weddingThemeRegistry = {
  royal: { label: "Royal Punjabi Palace", composition: "illustrated-arch" },
  royalV2: { label: "Royal Punjabi Palace v2", composition: "palace-card" },
  editorial: { label: "Modern Luxury", composition: "editorial" },
  phulkari: { label: "Punjabi Phulkari", composition: "illustrated-arch" },
  phulkariV2: { label: "Punjabi Phulkari v2", composition: "phulkari-card" },
  cinematic: { label: "Cinematic Wedding", composition: "cinematic" },
  rajasthani: { label: "Royal Rajasthani", composition: "rajasthani-card" },
  christian: { label: "Christian Elegance", composition: "christian-card" },
  maharashtrian: { label: "Maharashtrian Tradition", composition: "maharashtrian-card" },
  southIndian: { label: "South Indian Heritage", composition: "temple" },
  // Regional designs: the standalone invite (lib/regional-invite) in a full-screen iframe
  gujaratiBandhani: { label: "Gujarati Elegance", composition: "regional-invite" },
  bengaliTopor: { label: "Bengali Heritage", composition: "regional-invite" },
  teluguPelli: { label: "Telugu Tradition", composition: "regional-invite" },
  banarasiGhat: { label: "Banarasi Royal", composition: "regional-invite" },
  vedicMinimal: { label: "Vedic Minimal", composition: "regional-invite" },
  keralaKasavu: { label: "Kerala Kasavu", composition: "regional-invite" },
  emeraldNikah: { label: "Emerald Nikah", composition: "regional-invite" },
  kashmiriChinar: { label: "Kashmiri Chinar", composition: "regional-invite" },
  odiaKonark: { label: "Odia Konark", composition: "regional-invite" },
  seasideSunset: { label: "Seaside Sunset", composition: "regional-invite" },
} as const;

export type WeddingThemeId = keyof typeof weddingThemeRegistry;

export function isWeddingTheme(value: unknown): value is WeddingThemeId {
  return typeof value === "string" && Object.hasOwn(weddingThemeRegistry, value);
}

export const weddingThemes = (Object.keys(weddingThemeRegistry) as WeddingThemeId[]).map(
  (id) => [id, weddingThemeRegistry[id].label] as const,
);
