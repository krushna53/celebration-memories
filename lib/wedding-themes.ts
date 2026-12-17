/** Wedding designs share one event record and template. IDs already saved on events stay stable. */
export const weddingThemeRegistry = {
  royal: { label: "Royal Punjabi Palace", composition: "illustrated-arch" },
  royalV2: { label: "Royal Punjabi Palace v2", composition: "palace-card" },
  editorial: { label: "Modern Luxury", composition: "editorial" },
  phulkari: { label: "Punjabi Phulkari", composition: "illustrated-arch" },
  phulkariV2: { label: "Punjabi Phulkari v2", composition: "phulkari-card" },
  cinematic: { label: "Cinematic Wedding", composition: "cinematic" },
  rajasthani: { label: "Royal Rajasthani", composition: "jharokha" },
  christian: { label: "Christian Elegance", composition: "botanical" },
  maharashtrian: { label: "Maharashtrian Tradition", composition: "woven" },
  southIndian: { label: "South Indian Heritage", composition: "temple" },
} as const;

export type WeddingThemeId = keyof typeof weddingThemeRegistry;

export function isWeddingTheme(value: unknown): value is WeddingThemeId {
  return typeof value === "string" && Object.hasOwn(weddingThemeRegistry, value);
}

export const weddingThemes = (Object.keys(weddingThemeRegistry) as WeddingThemeId[]).map(
  (id) => [id, weddingThemeRegistry[id].label] as const,
);
