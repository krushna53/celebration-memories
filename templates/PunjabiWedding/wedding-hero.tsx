import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { WeddingImage } from "./wedding-image";
import styles from "./wedding.module.css";
import layouts from "./wedding-layouts.module.css";

export function WeddingHero({ themed, artwork, customArtwork, title, intro, date, startAt, hashtag, schedule, rsvp, exploreLabel }: {
  themed: boolean;
  artwork?: string;
  customArtwork?: string;
  title: string;
  intro: string;
  date: string | null;
  startAt?: string;
  hashtag?: string;
  schedule: boolean;
  rsvp: boolean;
  exploreLabel?: string;
}) {
  const hero = themed ? layouts.hero : artwork ? `${styles.hero} ${styles.portraitHero}` : styles.hero;
  return (
    <header className={hero}>
      {artwork && <div className={themed ? layouts.artwork : undefined}>
        {customArtwork ? (
          <WeddingImage src={customArtwork} width={1440} height={960} unoptimized sizes="100vw" alt="Couple wedding artwork"
            className={styles.portrait} fallback={<span className={layouts.artworkFallback} aria-hidden="true" />} />
        ) : (
          <Image src={artwork} width={1440} height={960} priority sizes="(min-width: 900px) 1100px, 100vw"
            alt="Illustrated Punjabi wedding couple" className={styles.portrait} />
        )}
      </div>}
      <div className={themed ? layouts.invitation : styles.invite}>
        {intro && <p className={styles.hosts}>{intro}</p>}
        <h1 id="punjabi-wedding-title" tabIndex={-1}>{title}</h1>
        {themed && <span className={layouts.flourish} aria-hidden="true">❧</span>}
        {date && <time dateTime={startAt}>{date}</time>}
        {hashtag && <p className={styles.hashtag}>{hashtag}</p>}
        {(schedule || rsvp) && (
          <nav aria-label="Wedding invitation" className={themed ? layouts.heroLinks : styles.nav}>
            {schedule && <a href="#ceremonies">{exploreLabel || "Explore Our Wedding Celebrations"} <ArrowRight size={15} aria-hidden="true" /></a>}
            {rsvp && <a href="#rsvp">RSVP</a>}
          </nav>
        )}
      </div>
    </header>
  );
}
