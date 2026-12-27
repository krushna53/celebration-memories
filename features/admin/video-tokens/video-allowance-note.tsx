import Link from "next/link";

import { tokensLabel, videoTokensFor, type VideoAllowance } from "@/lib/video-tokens";

/** Whether this many videos of this length can be started. A null length is checked when the render starts. */
export function canRenderVideo(allowance: VideoAllowance | null, seconds: number | null): boolean {
  return !allowance || allowance.includedLeft > 0 || allowance.balance >= videoTokensFor(seconds ?? 0);
}

/** One line under a render button: what the next video uses, and where to buy more. */
export function VideoAllowanceNote({ allowance, seconds }: { allowance: VideoAllowance; seconds: number | null }) {
  const { includedLeft, includedLimit, balance } = allowance;
  if (includedLeft > 0) {
    return (
      <p className="text-xs text-navy-700">
        {includedLeft} of {includedLimit} included videos left for this event.
      </p>
    );
  }
  const needed = seconds === null ? null : videoTokensFor(seconds);
  const short = !canRenderVideo(allowance, seconds);
  return (
    <p className={`text-xs ${short ? "text-amber-800" : "text-navy-700"}`}>
      {includedLimit > 0 ? `This event's ${includedLimit} included videos are used. ` : ""}
      {needed === null ? "Videos now use 1 token per 30 seconds" : `This video uses ${tokensLabel(needed)}`}; you have {balance}.{" "}
      <Link href="/admin/video-tokens" className="font-semibold text-navy-950 underline underline-offset-2">
        {short ? "Buy tokens" : "Video tokens"}
      </Link>
    </p>
  );
}
