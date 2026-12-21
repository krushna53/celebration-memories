import Link from "next/link";

import { otherDesignsHref, weddingDesignsHref } from "@/features/weddings/preview-catalog";
import { cn } from "@/lib/utils";

/** The "Designs" menu entry's two pages: wedding designs and every other sample event. */
const DESIGN_TABS = [
  { id: "wedding", label: "Wedding", href: weddingDesignsHref },
  { id: "others", label: "Others", href: otherDesignsHref },
] as const;

export function DesignTabs({ active, className }: { active: (typeof DESIGN_TABS)[number]["id"]; className?: string }) {
  return (
    <nav aria-label="Designs" className={cn("inline-flex gap-1 rounded-full border border-navy-950/10 bg-white/80 p-1 shadow-sm", className)}>
      {DESIGN_TABS.map((tab) => {
        const current = tab.id === active;
        return (
          <Link key={tab.id} href={tab.href} aria-current={current ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 min-w-24 items-center justify-center rounded-full px-5 text-sm font-semibold transition-colors",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-950",
              current ? "bg-navy-950 text-ivory-50 shadow" : "text-navy-800 hover:bg-navy-950/5 hover:text-navy-950",
            )}>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
