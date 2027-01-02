"use client";

import { ReelPlayer } from "@/features/ai-wedding-reels/reel-player";
import { getReel } from "@/lib/ai-wedding-reels";

/** A reel with its made-up couple, for the gallery. */
export function SamplePlayer({ slug, hindi = false }: { slug: string; hindi?: boolean }) {
  const reel = getReel(slug);
  return reel ? <ReelPlayer reel={reel} details={reel.sample[hindi ? "hi" : "en"]} watermark={false} /> : null;
}
