import themes from "@/lib/regional-invite/themes.json";

/**
 * The five regional wedding designs (Gujarati Bandhani, Bengali Topor, Telugu Pelli, Banarasi Ghat,
 * Vedic Minimal). Their page is the standalone invite from everymoment-5-templates
 * (lib/regional-invite/build.ts) shown in a full-screen iframe, not the shared wedding sections.
 * Wedding theme id (saved on events) → the theme id used by themes.json and the art folders
 * public/punjabi-wedding/regional/<id>/.
 */
export const regionalInviteThemeIds = {
  gujaratiBandhani: "gujarati-bandhani",
  bengaliTopor: "bengali-topor",
  teluguPelli: "telugu-pelli",
  banarasiGhat: "banarasi-ghat",
  vedicMinimal: "vedic-minimal",
} as const;

export type RegionalInviteThemeId = (typeof regionalInviteThemeIds)[keyof typeof regionalInviteThemeIds];

/** The themes.json id for a wedding theme, or null for every other design. */
export function regionalInviteTheme(weddingTheme: string | null | undefined): RegionalInviteThemeId | null {
  return weddingTheme && Object.hasOwn(regionalInviteThemeIds, weddingTheme)
    ? regionalInviteThemeIds[weddingTheme as keyof typeof regionalInviteThemeIds] : null;
}

/** The design's URL (/wedding-invitations/designs/<slug>) and name in the gallery. */
const publicNames: Record<RegionalInviteThemeId, { slug: string; label: string }> = {
  "gujarati-bandhani": { slug: "gujarati-elegance", label: "Gujarati Elegance" },
  "bengali-topor": { slug: "bengali-heritage", label: "Bengali Heritage" },
  "telugu-pelli": { slug: "telugu-tradition", label: "Telugu Tradition" },
  "banarasi-ghat": { slug: "banarasi-royal", label: "Banarasi Royal" },
  "vedic-minimal": { slug: "vedic-minimal", label: "Vedic Minimal" },
};

/** URL slug, name and one-line description (who it's for, how it looks) for the gallery. */
export const regionalInviteCatalog = (Object.keys(regionalInviteThemeIds) as (keyof typeof regionalInviteThemeIds)[]).map((theme) => {
  const id = regionalInviteThemeIds[theme];
  const entry = themes.find((item) => item.id === id)!;
  return { theme, id, ...publicNames[id], description: `${entry.look}. For ${entry.good_for}.` };
});
