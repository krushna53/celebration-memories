/**
 * Video tokens — what hosts pay for videos rendered on Shotstack once an
 * event's included videos are used. The charging itself happens in the
 * database (start_video_charge, migration 20261228100000_video_tokens.sql).
 */

/**
 * What's on sale. Change prices here; an order keeps the price it was made at.
 * Cost to compare with: a token is at most ~35 s of video, about US$0.23 at
 * Shotstack's pay-as-you-go rate (lib/usage-pricing.ts).
 */
export const VIDEO_TOKEN_PACKS = [
  { id: "small", tokens: 5, priceInr: 199 },
  { id: "medium", tokens: 15, priceInr: 499 },
  { id: "large", tokens: 40, priceInr: 1199 },
] as const;

export type VideoTokenPack = (typeof VIDEO_TOKEN_PACKS)[number];

export function videoTokenPack(id: unknown): VideoTokenPack | null {
  return VIDEO_TOKEN_PACKS.find((p) => p.id === id) ?? null;
}

/** 1 token per 30 seconds; up to 5 seconds over is free. Same rule as the database's video_tokens_for(). */
export function videoTokensFor(seconds: number): number {
  return Math.max(1, Math.ceil((seconds - 5) / 30));
}

/**
 * Exact length of a slideshow, as the renderer builds it (generate-slideshow-video/edit.ts):
 * photos crossfade, so each one after the first adds less than its full time.
 * Round it only for display; tokens are charged on the exact length.
 */
export function slideshowSeconds(photos: number, secondsPerPhoto: number): number {
  if (photos < 1) return 0;
  const step = secondsPerPhoto - Math.min(1, secondsPerPhoto / 3);
  return Number(((photos - 1) * step).toFixed(2)) + secondsPerPhoto;
}

export const tokensLabel = (n: number) => `${n} token${n === 1 ? "" : "s"}`;

export type VideoKind = "slideshow" | "video_edit" | "guest_reel";

/** What a host can still render: the event's included videos first, then their own tokens. */
export interface VideoAllowance {
  includedLimit: number;
  includedLeft: number;
  balance: number;
}

/** Shotstack's own words about our account mean nothing to a host. */
export function friendlyRenderError(message: string): string {
  return isRendererUnpaid(message)
    ? "Video making is paused on our side right now. Nothing was used from your videos or tokens. Please try again later."
    : message;
}

export function isRendererUnpaid(message: string | null | undefined): boolean {
  return /payment required|insufficient credit/i.test(message ?? "");
}
