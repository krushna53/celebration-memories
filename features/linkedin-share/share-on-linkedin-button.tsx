import Link from "next/link";
import { Share2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Drop this next to any page a host owns (their event, a wedding site, a
 * sample) to open the LinkedIn share screen with that page already filled in.
 * One component, used wherever it makes sense; pages don't each need
 * their own share logic.
 */
export function ShareOnLinkedInButton({ url, className, label = "Share on LinkedIn" }: { url: string; className?: string; label?: string }) {
  return (
    <Link
      href={`/admin/linkedin?url=${encodeURIComponent(url)}`}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-navy-600/30 px-4 py-2 text-sm font-medium text-navy-600 transition hover:bg-navy-600/10",
        className,
      )}
    >
      <Share2 aria-hidden="true" className="h-4 w-4" />
      {label}
    </Link>
  );
}
