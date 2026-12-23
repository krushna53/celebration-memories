import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { CopyHashtag, SectionPetals } from "./palace-v2-motion";
import motionStyles from "./palace-v2.module.css";
import Image from "next/image";
import { BlessingLine } from "./wedding-extras";
import { WeddingImage } from "./wedding-image";
import styles from "./wedding.module.css";
import layouts from "./wedding-layouts.module.css";

export function WeddingHero({ themed, artwork, customArtwork, title, intro, date, startAt, hashtag, schedule, rsvp, exploreLabel, motion, animated, petals, venue, venueAddress, blessing }: {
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
  /** Royal Punjabi Palace: the lines rise in one after another (palace-v2-motion.tsx). */
  motion?: boolean;
  /** Lines rise in and petals fall (Royal Punjabi Palace, Phulkari). */
  animated?: boolean;
  petals?: "rose" | "phulkari";
  /** God's name / blessing, above the invitation line. */
  blessing?: string;
  /** Royal Punjabi Palace shows the venue under the date. */
  venue?: string;
  venueAddress?: string;
}) {
  if (motion) return <RoyalHero {...{ artwork, customArtwork, title, intro, date, startAt, hashtag, schedule, rsvp, exploreLabel, venue, venueAddress, blessing }} />;
  const rise = (step: number) => animated ? { "data-reveal": "", style: { transitionDelay: `${step * 160}ms` } } : {};
  const hero = themed ? layouts.hero : artwork ? `${styles.hero} ${styles.portraitHero}` : styles.hero;
  return (
    <header className={hero}>
      {animated && <SectionPetals loop art={petals} />}
      {artwork && <div className={[themed ? layouts.artwork : ""].join(" ").trim() || undefined}>
        {customArtwork ? (
          <WeddingImage src={customArtwork} width={1440} height={960} unoptimized sizes="100vw" alt="Couple wedding artwork"
            className={styles.portrait} fallback={<span className={layouts.artworkFallback} aria-hidden="true" />} />
        ) : (
          <Image src={artwork} width={1440} height={960} priority sizes="(min-width: 900px) 1100px, 100vw"
            alt="Illustrated Punjabi wedding couple" className={styles.portrait} />
        )}
      </div>}
      <div className={themed ? layouts.invitation : styles.invite}>
        <BlessingLine text={blessing} />
        {intro && <p {...rise(0)} className={styles.hosts}>{intro}</p>}
        <h1 {...rise(1)} data-reveal-style={animated ? "title" : undefined} id="punjabi-wedding-title" tabIndex={-1} className={styles.title}>{title}</h1>
        {themed && <span className={layouts.flourish} aria-hidden="true">❧</span>}
        {date && <time {...rise(2)} dateTime={startAt}>{date}</time>}
        {hashtag && <span {...rise(3)}><CopyHashtag hashtag={hashtag} className={`${styles.hashtag} ${motionStyles.hashtagInline}`} /></span>}
        {(schedule || rsvp) && (
          <nav {...rise(4)} aria-label="Wedding invitation" className={themed ? layouts.heroLinks : styles.nav}>
            {schedule && <a href="#ceremonies">{exploreLabel || "Explore Our Wedding Celebrations"} <ArrowRight size={15} aria-hidden="true" /></a>}
            {rsvp && <a href="#rsvp">RSVP</a>}
          </nav>
        )}
      </div>
    </header>
  );
}

/** Two gold wedding rings, for the top of the Royal Punjabi Palace invitation. */
function Rings() {
  return (
    <svg viewBox="0 0 52 30" width="46" height="27" aria-hidden="true" className={motionStyles.royalRings}>
      <circle cx="19" cy="16" r="10.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <circle cx="33" cy="16" r="10.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M19 2.2l2.6 2.8-2.6 2.6-2.6-2.6z" fill="currentColor" />
    </svg>
  );
}

/**
 * Royal Punjabi Palace hero: the couple's picture melts into the paper, then one centred column:
 * rings, invitation line, names, a diamond rule, date and venue, the hashtag and the call to action.
 * Whatever picture the couple chooses, the layout stays the same. The lines rise in one after another.
 */
function RoyalHero({ artwork, customArtwork, title, intro, date, startAt, hashtag, schedule, rsvp, exploreLabel, venue, venueAddress, blessing }: {
  artwork?: string; customArtwork?: string; title: string; intro: string; date: string | null; startAt?: string; hashtag?: string;
  schedule: boolean; rsvp: boolean; exploreLabel?: string; venue?: string; venueAddress?: string; blessing?: string;
}) {
  const rise = (step: number) => ({ "data-reveal": "", style: { transitionDelay: `${step * 150}ms` } });
  const address = venueAddress && venue && venueAddress.startsWith(venue.trim()) ? undefined : venueAddress;
  return (
    <header className={`${layouts.hero} ${motionStyles.royalHero}`}>
      <SectionPetals loop />
      {artwork && <div className={`${motionStyles.royalArt} ${motionStyles.kenBurns}`}>
        {customArtwork ? (
          <WeddingImage src={customArtwork} width={1440} height={960} unoptimized sizes="100vw" alt="Couple wedding artwork"
            className={styles.portrait} fallback={<span className={layouts.artworkFallback} aria-hidden="true" />} />
        ) : (
          <Image src={artwork} width={1440} height={960} priority sizes="(min-width: 900px) 1100px, 100vw"
            alt="Illustrated Punjabi wedding couple" className={styles.portrait} />
        )}
      </div>}
      <div className={motionStyles.royalInvite}>
        <span {...rise(0)} data-reveal-style="zoom" className={motionStyles.royalRule}><Rings /></span>
        <BlessingLine text={blessing} />
        {intro && <p {...rise(1)} className={motionStyles.royalIntro}>{intro}</p>}
        <h1 {...rise(2)} data-reveal-style="title" id="punjabi-wedding-title" tabIndex={-1}>{title}</h1>
        <span {...rise(3)} className={`${motionStyles.royalRule} ${motionStyles.royalDiamond}`} aria-hidden="true"><i /></span>
        {date && <p {...rise(4)} className={motionStyles.royalMeta}><CalendarDays size={20} aria-hidden="true" /><time dateTime={startAt}>{date}</time></p>}
        {venue && <p {...rise(5)} className={motionStyles.royalMeta}>
          <MapPin size={20} aria-hidden="true" />
          <span>{venue}{address && <small>{address}</small>}</span>
        </p>}
        {hashtag && <span {...rise(6)}><CopyHashtag hashtag={hashtag} className={`${styles.hashtag} ${motionStyles.hashtagInline}`} /></span>}
        {(schedule || rsvp) && (
          <nav {...rise(7)} aria-label="Wedding invitation" className={motionStyles.royalLinks}>
            {schedule && <a href="#ceremonies">{exploreLabel || "Explore Our Wedding Celebrations"} <ArrowRight size={17} aria-hidden="true" /></a>}
            {rsvp && <a href="#rsvp">RSVP</a>}
          </nav>
        )}
      </div>
    </header>
  );
}
