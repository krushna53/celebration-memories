import type { WeddingThemeId } from "@/lib/wedding-themes";
import type { TemplateTheme } from "@/lib/template-catalog";

export const punjabiWeddingTheme: TemplateTheme = {
  colors: {
    navy950: "#34251f", navy900: "#402e26", navy800: "#503a30", navy700: "#5e4538", navy600: "#6f5141",
    gold100: "#fbefde", gold200: "#eedbbd", gold300: "#dbc09a", gold400: "#bf9663", gold500: "#a77944", gold600: "#825828",
    ivory50: "#fffaf3", ivory100: "#f5e9dd", ivory200: "#e7d5c6",
  },
  fontDisplayVar: "Georgia, serif",
  fontSansVar: "var(--font-sans), sans-serif",
  animation: "luxury",
  highlightSurface: "light",
};

const palettes: Partial<Record<WeddingThemeId, Pick<TemplateTheme["colors"], "navy950" | "gold500" | "gold600" | "ivory50" | "ivory100">>> = {
  royal: { navy950: "#42352C", gold500: "#B38A49", gold600: "#70252B", ivory50: "#FFF8EA", ivory100: "#F4E5C9" },
  royalV2: { navy950: "#42352C", gold500: "#B38A49", gold600: "#8C1B27", ivory50: "#FEF4E3", ivory100: "#F7E6CB" },
  editorial: { navy950: "#392918", gold500: "#a9815d", gold600: "#54351f", ivory50: "#faf5ee", ivory100: "#eee1d4" },
  phulkari: { navy950: "#431d29", gold500: "#d9872c", gold600: "#990447", ivory50: "#fff4d5", ivory100: "#ffe8ba" },
  phulkariV2: { navy950: "#3d1a22", gold500: "#d9a441", gold600: "#a3123f", ivory50: "#fdf1d8", ivory100: "#fbe8c4" },
  cinematic: { navy950: "#320c12", gold500: "#bd8a46", gold600: "#71372d", ivory50: "#fff0dd", ivory100: "#f7e1ca" },
  rajasthani: { navy950: "#482e24", gold500: "#a9623c", gold600: "#7c3828", ivory50: "#f9eddb", ivory100: "#f1d4bc" },
  christian: { navy950: "#394b3f", gold500: "#807d59", gold600: "#485b4d", ivory50: "#fffbf5", ivory100: "#eef0e5" },
  maharashtrian: { navy950: "#462322", gold500: "#a66c29", gold600: "#75233b", ivory50: "#fff4df", ivory100: "#f3d8a3" },
  southIndian: { navy950: "#284632", gold500: "#8e6c35", gold600: "#254b37", ivory50: "#fff9e7", ivory100: "#e5ecd7" },
};

export function weddingPlatformTheme(id: WeddingThemeId | null): TemplateTheme {
  const palette = id ? palettes[id] : undefined;
  return palette ? { ...punjabiWeddingTheme, colors: { ...punjabiWeddingTheme.colors, ...palette } } : punjabiWeddingTheme;
}
