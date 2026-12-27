// Builds the Shotstack edit (JSON timeline) for a Slideshow Video. Pure and
// framework-free so tests/slideshow-video.cjs can check it without a render.

export type SlideshowFormat = "landscape" | "vertical";

export interface SlideInput {
  url: string;
  captionTitle: string | null;
  captionSubtitle: string | null;
  /** Photo width / height, measured in the browser. Null when it couldn't be read. */
  aspect?: number | null;
}

export interface SlideshowEditInput {
  slides: SlideInput[];
  secondsPerPhoto: number;
  audioUrl: string | null;
  showCaptions: boolean;
  theme: { primaryColor: string; secondaryColor: string; fontFamily: string };
  /** Missing on calls from pages opened before vertical existed: landscape. */
  format?: SlideshowFormat;
}

/** Renders are billed per minute and the caller chooses the slides, so both are capped here. */
export const MAX_SLIDES = 60;
const MIN_SECONDS = 1;
const MAX_SECONDS = 6;

const EFFECTS = ["zoomIn", "slideLeft", "slideRight", "zoomOut", "slideUp", "slideDown"];

const LAYOUT = {
  landscape: { width: 1280, height: 720, captionHeight: 160, captionOffset: 0.04, title: 34, sub: 19 },
  // The caption sits above the bottom fifth, which Instagram and WhatsApp cover with their own buttons and text.
  vertical: { width: 1080, height: 1920, captionHeight: 260, captionOffset: 0.2, title: 58, sub: 34 },
} as const;

/** A photo at least this tall for its width (4:5 and up) can fill a 9:16 frame; anything wider would lose people at the sides. */
const FILLS_VERTICAL_MAX_ASPECT = 0.8;

/** Minimal HTML-escaping for host-entered text before it goes into Shotstack's `html` asset. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** "#c9a227" -> "rgba(201,162,39,alpha)" — Shotstack's HTML asset `background` accepts rgba() for a translucent caption bar. */
function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function buildSlideshowEdit(input: SlideshowEditInput) {
  const { slides, audioUrl, showCaptions, theme } = input;
  const vertical = input.format === "vertical";
  const layout = LAYOUT[vertical ? "vertical" : "landscape"];

  // Each clip starts slightly before the previous one ends so the fade
  // transitions actually crossfade rather than cut — same timing trick
  // Shotstack's own image-slideshow example uses.
  const seconds = Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, input.secondsPerPhoto || 3));
  const overlap = Math.min(1, seconds / 3);
  const timing = (i: number) => ({ start: Number((i * (seconds - overlap)).toFixed(2)), length: seconds });
  const transition = { in: "fade", out: "fade" };

  const fills = (slide: SlideInput) => !vertical || (!!slide.aspect && slide.aspect <= FILLS_VERTICAL_MAX_ASPECT);

  const photoClips = slides.map((slide, i) => ({
    asset: { type: "image", src: slide.url },
    ...timing(i),
    // A wide photo in a vertical video is shown whole, over a blurred copy of itself.
    ...(fills(slide) ? { effect: EFFECTS[i % EFFECTS.length] } : { fit: "contain", effect: "zoomInSlow" }),
    transition,
  }));

  const backdropClips = slides.flatMap((slide, i) =>
    fills(slide)
      ? []
      : [{ asset: { type: "image", src: slide.url }, ...timing(i), fit: "crop", filter: "blur", opacity: 0.6, transition }],
  );

  const captionClips = showCaptions
    ? slides.flatMap((slide, i) => {
        if (!slide.captionTitle) return [];
        const html = [
          `<p class="title">${escapeHtml(slide.captionTitle)}</p>`,
          slide.captionSubtitle ? `<p class="sub">${escapeHtml(slide.captionSubtitle)}</p>` : "",
        ].join("");
        const css = [
          `.title{font-family:'${theme.fontFamily}',serif;color:${theme.primaryColor};font-size:${layout.title}px;font-weight:600;margin:0;}`,
          `.sub{font-family:'${theme.fontFamily}',serif;color:#ffffff;font-size:${layout.sub}px;font-weight:400;margin:4px 0 0;opacity:0.9;}`,
        ].join(" ");
        return [
          {
            asset: {
              type: "html",
              html,
              css,
              width: layout.width,
              height: layout.captionHeight,
              background: hexToRgba(theme.secondaryColor, 0.55),
              position: vertical ? "center" : "bottom",
            },
            ...timing(i),
            position: "bottom",
            offset: { y: layout.captionOffset },
          },
        ];
      })
    : [];

  // First track is on top.
  const tracks = [captionClips, photoClips, backdropClips].filter((clips) => clips.length > 0).map((clips) => ({ clips }));

  return {
    timeline: { tracks, ...(audioUrl ? { soundtrack: { src: audioUrl, effect: "fadeInFadeOut" } } : {}) },
    output: { format: "mp4", size: { width: layout.width, height: layout.height } },
  };
}
