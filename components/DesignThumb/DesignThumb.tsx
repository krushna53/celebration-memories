// DesignThumb.tsx
// Fills the empty arch on regional design thumbnails with a live mini-invite
// (regional greeting, couple names, date, city). The caller passes the names, date and
// city: the design's own sample couple, or the customer's (see couple-design-thumb.tsx).
//
// Usage (features/weddings/couple-design-thumb.tsx, on /weddings/designs):
//   <DesignThumb slug="bengali-heritage" src={...} bride="Priya" groom="Rahul" date="12 · 02 · 2027" city="Kolkata" />
// The fonts come from ./fonts.ts: put designThumbFonts on an ancestor.

import Image from "next/image";
import styles from "./DesignThumb.module.css";

type Motif = "mirror" | "alpona" | "kalash" | "diya" | "lotus";

type ThumbConfig = {
  top: number; // % from top of image where the content block starts
  height: number; // % height of the content block
  width: number; // % width (inside the arch)
  scale?: number; // shrinks the whole block where the arch has less room
  greeting: string;
  greetingFont: string;
  greetingSize?: string;
  ink: string; // names colour
  greetingInk: string;
  accent: string; // "&" and divider
  dot: string;
  metaInk?: string; // date + city colour (defaults to ink)
  shadow?: string;
  /** Left out on the designs with photographed frames: no drawn icon there. */
  motif?: Motif;
};

export const THUMBS: Record<string, ThumbConfig> = {
  "gujarati-elegance": {
    top: 30, height: 56, width: 24,
    greeting: "॥ શુભ લગ્ન ॥", greetingFont: "var(--font-gujarati), 'Noto Serif Gujarati', serif",
    ink: "#7A1420", greetingInk: "#B0202E", accent: "#2F7A3A", dot: "#2F7A3A", motif: "mirror",
  },
  "bengali-heritage": {
    top: 30, height: 56, width: 24,
    greeting: "শুভ বিবাহ", greetingFont: "var(--font-bengali), 'Noto Serif Bengali', serif",
    ink: "#7E0F18", greetingInk: "#B3141F", accent: "#B3141F", dot: "#B3141F", motif: "alpona",
  },
  "telugu-tradition": {
    top: 34, height: 50, width: 23,
    greeting: "శుభ వివాహం", greetingFont: "var(--font-telugu), 'Noto Serif Telugu', serif",
    ink: "#5B2A0E", greetingInk: "#2F6B2A", accent: "#C98A12", dot: "#2F6B2A", motif: "kalash",
  },
  "banarasi-royal": {
    // ends above the temple spires, which start at 64% of the picture
    top: 18.5, height: 51, width: 28, scale: 0.86,
    greeting: "॥ शुभ विवाह ॥", greetingFont: "var(--font-devanagari), 'Tiro Devanagari Hindi', serif",
    ink: "#FFF3DC", greetingInk: "#F2C66D", accent: "#F2C66D", dot: "#F2C66D", metaInk: "#3B2160",
    shadow: "0 1px 6px rgba(30,15,60,.55)", motif: "diya",
  },
  "vedic-minimal": {
    top: 28, height: 56, width: 22,
    greeting: "ॐ", greetingFont: "var(--font-devanagari), 'Tiro Devanagari Hindi', serif", greetingSize: "4.2cqw",
    ink: "#3A2E26", greetingInk: "#B0553A", accent: "#B08D57", dot: "#B0553A", motif: "lotus",
  },
  "kerala-kasavu": {
    top: 26, height: 56, width: 22,
    greeting: "Shubha Vivaham", greetingFont: "var(--font-cormorant), 'Cormorant Garamond', serif", greetingSize: "2.7cqw",
    ink: "#0F4A2C", greetingInk: "#8A6414", accent: "#B08A2E", dot: "#B08A2E",
  },
  "emerald-nikah": {
    top: 28, height: 56, width: 24,
    greeting: "Nikah Mubarak", greetingFont: "var(--font-cormorant), 'Cormorant Garamond', serif", greetingSize: "2.7cqw",
    ink: "#0B4F42", greetingInk: "#8A6414", accent: "#B08A2E", dot: "#B08A2E",
  },
  "kashmiri-chinar": {
    top: 32, height: 52, width: 23,
    greeting: "Shubh Vivah", greetingFont: "var(--font-cormorant), 'Cormorant Garamond', serif", greetingSize: "2.7cqw",
    ink: "#7A2A12", greetingInk: "#A2481C", accent: "#B5651D", dot: "#B5651D",
  },
  "odia-konark": {
    top: 30, height: 54, width: 23,
    greeting: "Shubha Bibaha", greetingFont: "var(--font-cormorant), 'Cormorant Garamond', serif", greetingSize: "2.7cqw",
    ink: "#7E0F18", greetingInk: "#A3221F", accent: "#B07A1E", dot: "#B07A1E",
  },
  "seaside-sunset": {
    top: 32, height: 54, width: 24,
    greeting: "With love", greetingFont: "var(--font-cormorant), 'Cormorant Garamond', serif", greetingSize: "2.7cqw",
    ink: "#8E2560", greetingInk: "#1F7F8A", accent: "#C0457F", dot: "#C0457F",
  },
};

function MotifIcon({ type, color }: { type: Motif; color: string }) {
  switch (type) {
    case "mirror":
      return (
        <svg className={styles.motif} style={{ width: "5cqw", height: "5cqw" }} viewBox="0 0 40 40" aria-hidden>
          <circle cx="20" cy="20" r="9" fill="#E9EEF2" stroke={color} strokeWidth="2.5" />
          <circle cx="20" cy="20" r="14" fill="none" stroke="#B0202E" strokeWidth="1.6" strokeDasharray="2 3" />
          <circle cx="20" cy="20" r="3" fill="#B0202E" />
        </svg>
      );
    case "alpona":
      return (
        <svg className={styles.motif} style={{ width: "6cqw", height: "6cqw" }} viewBox="0 0 40 40" aria-hidden>
          <g fill="none" stroke={color} strokeWidth="1.6">
            {Array.from({ length: 8 }).map((_, k) => (
              <path key={k} d="M20 20C17 14 17 9 20 4C23 9 23 14 20 20Z" transform={`rotate(${k * 45} 20 20)`} />
            ))}
            <circle cx="20" cy="20" r="3.5" />
          </g>
        </svg>
      );
    case "kalash":
      return (
        <svg className={styles.motif} style={{ width: "5.4cqw", height: "5.4cqw" }} viewBox="0 0 40 40" aria-hidden>
          <path d="M13 20c-4 2-6 6-6 9 0 5 6 8 13 8s13-3 13-8c0-3-2-7-6-9zM12 20h16M16 20v-3h8v3" fill="#E8B22E" stroke="#8B5A0E" strokeWidth="1.2" />
          <path d="M20 16c-3 0-5-2-5-4 0-3 2-5 5-5s5 2 5 5c0 2-2 4-5 4z" fill="#9C6B2E" />
          <path d="M15 14l-7-5M25 14l7-5M20 8V3" stroke="#2F6B2A" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="20" cy="29" r="2" fill="#B11E2B" />
        </svg>
      );
    case "diya":
      return (
        <svg className={styles.motif} style={{ width: "5.4cqw", height: "5.4cqw" }} viewBox="0 0 40 40" aria-hidden>
          <path d="M20 22c-4-3-4-8 0-14 4 6 4 11 0 14z" fill="#FFD27A" />
          <path d="M20 21c-1.6-1.5-1.6-3.5 0-6 1.6 2.5 1.6 4.5 0 6z" fill="#fff" />
          <path d="M7 24c3 8 23 8 26 0z" fill="#E7A84A" />
        </svg>
      );
    case "lotus":
      return (
        <svg className={styles.motif} style={{ width: "6cqw", height: "4.2cqw" }} viewBox="0 0 60 40" aria-hidden>
          <g fill="none" stroke="#B08D57" strokeWidth="1.8">
            <path d="M30 34c-4-6-4-14 0-24 4 10 4 18 0 24zM30 34c-8-2-14-8-17-17 9 2 15 8 17 17zM30 34c8-2 14-8 17-17-9 2-15 8-17 17zM10 36h40" />
          </g>
        </svg>
      );
  }
}

type Props = {
  slug: string;
  src: string;
  alt?: string;
  bride?: string;
  groom?: string;
  date?: string;
  city?: string;
  className?: string;
};

export default function DesignThumb({ slug, src, alt = "", bride = "", groom = "", date = "", city = "", className }: Props) {
  const c = THUMBS[slug];
  // Long names shrink to stay inside the arch; both keep one size.
  const longest = Math.max(bride.length, groom.length, 1);
  const nameSize = c && `${Math.min(5.3, c.width / (0.46 * longest)).toFixed(2)}cqw`;
  return (
    <div className={`${styles.wrap} ${className ?? ""}`}>
      <Image src={src} alt={alt} width={768} height={512} className="aspect-[3/2] w-full object-cover" />
      {c && (
        <div
          className={styles.overlay}
          style={{ top: `${c.top}%`, height: `${c.height}%`, width: `${c.width}%`, color: c.ink, textShadow: c.shadow, transform: c.scale ? `translateX(-50%) scale(${c.scale})` : undefined }}
          aria-hidden
        >
          {c.motif && <MotifIcon type={c.motif} color={c.dot} />}
          <div className={styles.greeting} style={{ fontFamily: c.greetingFont, color: c.greetingInk, fontSize: c.greetingSize }}>
            {c.greeting}
          </div>
          <div className={styles.name} style={{ fontSize: nameSize }}>{bride}</div>
          <div className={styles.amp} style={{ color: c.accent }}>&amp;</div>
          <div className={styles.name} style={{ fontSize: nameSize }}>{groom}</div>
          <div className={styles.divider} style={{ color: c.metaInk ?? c.accent }}>
            <b /><i style={{ background: c.dot }} /><b />
          </div>
          <div className={styles.date} style={{ color: c.metaInk, textShadow: c.metaInk ? "none" : undefined }}>{date}</div>
          <div className={styles.city} style={{ color: c.metaInk, textShadow: c.metaInk ? "none" : undefined }}>
            {city.toUpperCase()}
          </div>
        </div>
      )}
    </div>
  );
}
