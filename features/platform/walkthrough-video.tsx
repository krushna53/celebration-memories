import { cn } from "@/lib/utils";

/**
 * A product video on a marketing page. Nothing but the poster picture is
 * downloaded until the visitor presses play. Files live in public/videos:
 * <name>.mp4, <name>.webp (poster) and, for a video with a voice, <name>.vtt.
 */
export function WalkthroughVideo({
  name,
  label,
  width,
  height,
  captions = false,
  className,
}: {
  name: string;
  /** What the video shows, for screen readers. */
  label: string;
  width: number;
  height: number;
  captions?: boolean;
  className?: string;
}) {
  return (
    <video
      controls
      playsInline
      preload="none"
      poster={`/videos/${name}.webp`}
      width={width}
      height={height}
      aria-label={label}
      className={cn("h-auto w-full rounded-2xl border border-navy-950/10 bg-ivory-50 shadow-lg", className)}
    >
      <source src={`/videos/${name}.mp4`} type="video/mp4" />
      {captions ? <track kind="captions" src={`/videos/${name}.vtt`} srcLang="en" label="English" /> : null}
    </video>
  );
}
