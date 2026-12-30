import themes from "@/lib/regional-invite/themes.json";

/**
 * The regional wedding designs. The first five came from everymoment-5-templates; the others have
 * photo-like art made in the Figma file "EveryMoment – realistic wedding design art". Their page is
 * the standalone invite from everymoment-5-templates (lib/regional-invite/build.ts) shown in a full-screen iframe, not the shared wedding sections.
 * Wedding theme id (saved on events) → the theme id used by themes.json and the art folders
 * public/punjabi-wedding/regional/<id>/.
 */
export const regionalInviteThemeIds = {
  gujaratiBandhani: "gujarati-bandhani",
  bengaliTopor: "bengali-topor",
  teluguPelli: "telugu-pelli",
  banarasiGhat: "banarasi-ghat",
  vedicMinimal: "vedic-minimal",
  keralaKasavu: "kerala-kasavu",
  emeraldNikah: "emerald-nikah",
  kashmiriChinar: "kashmiri-chinar",
  odiaKonark: "odia-konark",
  seasideSunset: "seaside-sunset",
} as const;

export type RegionalInviteThemeId = (typeof regionalInviteThemeIds)[keyof typeof regionalInviteThemeIds];

/** The themes.json id for a wedding theme, or null for every other design. */
export function regionalInviteTheme(weddingTheme: string | null | undefined): RegionalInviteThemeId | null {
  return weddingTheme && Object.hasOwn(regionalInviteThemeIds, weddingTheme)
    ? regionalInviteThemeIds[weddingTheme as keyof typeof regionalInviteThemeIds] : null;
}

/** The design's URL (/weddings/designs/<slug>) and name in the gallery. */
const publicNames: Record<RegionalInviteThemeId, { slug: string; label: string }> = {
  "gujarati-bandhani": { slug: "gujarati-elegance", label: "Gujarati Elegance" },
  "bengali-topor": { slug: "bengali-heritage", label: "Bengali Heritage" },
  "telugu-pelli": { slug: "telugu-tradition", label: "Telugu Tradition" },
  "banarasi-ghat": { slug: "banarasi-royal", label: "Banarasi Royal" },
  "vedic-minimal": { slug: "vedic-minimal", label: "Vedic Minimal" },
  "kerala-kasavu": { slug: "kerala-kasavu", label: "Kerala Kasavu" },
  "emerald-nikah": { slug: "emerald-nikah", label: "Emerald Nikah" },
  "kashmiri-chinar": { slug: "kashmiri-chinar", label: "Kashmiri Chinar" },
  "odia-konark": { slug: "odia-konark", label: "Odia Konark" },
  "seaside-sunset": { slug: "seaside-sunset", label: "Seaside Sunset" },
};

/** URL slug, name and one-line description (who it's for, how it looks) for the gallery. */
export const regionalInviteCatalog = (Object.keys(regionalInviteThemeIds) as (keyof typeof regionalInviteThemeIds)[]).map((theme) => {
  const id = regionalInviteThemeIds[theme];
  const entry = themes.find((item) => item.id === id)!;
  return { theme, id, ...publicNames[id], description: `${entry.look}. For ${entry.good_for}.` };
});
