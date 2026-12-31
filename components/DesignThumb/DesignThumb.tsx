// DesignThumb.tsx
// A regional design's thumbnail: its full-scene picture with the regional greeting, the couple's names, date and city
// across the bottom, on a shade in the design's own colour. The caller passes the names, date and city: the design's
// own sample couple, or the customer's (see couple-design-thumb.tsx). Designs not in THUMBS show the picture alone.
//
// Usage (features/weddings/couple-design-thumb.tsx, on /weddings/designs):
//   <DesignThumb slug="bengali-heritage" src={...} bride="Priya" groom="Rahul" date="12 · 02 · 2027" city="Kolkata" />
// The fonts come from ./fonts.ts: put designThumbFonts on an ancestor.

import Image from "next/image";
import styles from "./DesignThumb.module.css";

type ThumbConfig = {
  greeting: string;
  /** Defaults to Cormorant, like the names. */
  greetingFont?: string;
  /** The shade behind the words, as "r g b". Dark: the words are cream. */
  shade: string;
  /** Greeting and "&". */
  accent: string;
};

const DEVANAGARI = "var(--font-devanagari), 'Tiro Devanagari Hindi', serif";

export const THUMBS: Record<string, ThumbConfig> = {
  "gujarati-elegance": { greeting: "॥ શુભ લગ્ન ॥", greetingFont: "var(--font-gujarati), 'Noto Serif Gujarati', serif", shade: "92 10 22", accent: "#FFD27A" },
  "bengali-heritage": { greeting: "শুভ বিবাহ", greetingFont: "var(--font-bengali), 'Noto Serif Bengali', serif", shade: "104 8 18", accent: "#FFE3B0" },
  "telugu-tradition": { greeting: "శుభ వివాహం", greetingFont: "var(--font-telugu), 'Noto Serif Telugu', serif", shade: "38 58 18", accent: "#FFD25E" },
  "banarasi-royal": { greeting: "॥ शुभ विवाह ॥", greetingFont: DEVANAGARI, shade: "34 20 74", accent: "#F2C66D" },
  "vedic-minimal": { greeting: "ॐ", greetingFont: DEVANAGARI, shade: "52 62 74", accent: "#F0D9A8" },
  "kerala-kasavu": { greeting: "Shubha Vivaham", shade: "12 48 30", accent: "#F2CF7A" },
  "emerald-nikah": { greeting: "Nikah Mubarak", shade: "4 52 42", accent: "#EFD08A" },
  "kashmiri-chinar": { greeting: "Shubh Vivah", shade: "96 30 12", accent: "#FFD08F" },
  "odia-konark": { greeting: "Shubha Bibaha", shade: "78 8 16", accent: "#FFC861" },
  "seaside-sunset": { greeting: "With love", shade: "104 24 72", accent: "#FFD3B0" },
};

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
  // Long names shrink to stay on one line.
  const nameSize = `${Math.min(8, 88 / (0.46 * (bride.length + groom.length + 3))).toFixed(2)}cqw`;
  return (
    <div className={`${styles.wrap} ${className ?? ""}`}>
      <Image src={src} alt={alt} width={960} height={640} className="aspect-[3/2] w-full object-cover" />
      {c && (
        <div
          className={styles.overlay}
          style={{ backgroundImage: `linear-gradient(to top, rgb(${c.shade} / 0.92), rgb(${c.shade} / 0.74) 42%, rgb(${c.shade} / 0.38) 70%, rgb(${c.shade} / 0))` }}
          aria-hidden
        >
          <div className={styles.greeting} style={{ fontFamily: c.greetingFont, color: c.accent }}>{c.greeting}</div>
          <div className={styles.names} style={{ fontSize: nameSize }}>
            {bride} <span style={{ color: c.accent }}>&amp;</span> {groom}
          </div>
          <div className={styles.meta}>
            <span>{date}</span>
            {date && city && <i style={{ background: c.accent }} />}
            <span>{city.toUpperCase()}</span>
          </div>
        </div>
      )}
    </div>
  );
}
