import Image from "next/image";
import { CopyHashtag, FallingPetals, PalaceReveal } from "./palace-v2-motion";
import type { ReactNode } from "react";
import { ArrowRight, BedDouble, CalendarDays, Gift, Info, MapPin, Plane } from "lucide-react";

import { safeWeddingUrl, type PreviewCeremony } from "@/lib/wedding-content";
import type { SayWords } from "@/lib/wedding-parts";
import type { CountdownLabels } from "./countdown";
import { PalaceCountdown } from "./palace-v2-countdown";
import { BlessingLine } from "./wedding-extras";
import { WeddingImage } from "./wedding-image";
import styles from "./palace-v2.module.css";

/**
 * Royal Punjabi Palace v2 (wedding theme "royalV2"): the whole invitation on one framed card —
 * couple artwork beside the names, four countdown cards, the ceremonies list next to the welcome
 * note, three guest cards and a floral closing. Same event data as every other wedding theme.
 */

const CEREMONY_ART: Record<string, string> = {
  mehendi: "/punjabi-wedding/royal-detail.webp",
  sagan: "/punjabi-wedding/royal-decor.webp",
  haldi: "/punjabi-wedding/maharashtrian-decor.webp",
  sangeet: "/punjabi-wedding/cinematic-detail.webp",
  baraat: "/punjabi-wedding/rajasthani-decor.webp",
  anand: "/punjabi-wedding/palace.webp",
  reception: "/punjabi-wedding/cinematic-decor.webp",
};
const ART_CYCLE = Object.values(CEREMONY_ART);

const DAYS = /\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/g;
const MONTHS = /\b(January|February|March|April|June|July|August|September|October|November|December)\b/g;

/** "Friday, 26 November 2027 · 2:00 PM" → "Fri, 26 Nov 2027 • 2:00 PM" (free text, so only whole words change). */
export function shortCeremonyTime(text: string): string {
  return text.replace(DAYS, (day) => day.slice(0, 3)).replace(MONTHS, (month) => month.slice(0, 3)).replace(/\s*·\s*/g, " • ");
}

function Flourish({ className }: { className?: string }) {
  return (
    <svg className={`${styles.flourish} ${className ?? ""}`} viewBox="0 0 240 16" aria-hidden="true">
      <path d="M6 8H96M144 8H234" stroke="currentColor" strokeWidth=".8" strokeLinecap="round" opacity=".75" />
      <path d="M96 8l4-2.3 4 2.3-4 2.3zM136 8l4-2.3 4 2.3-4 2.3z" fill="currentColor" />
      <path d="M120 1.8c2.5 2.3 2.5 4.6 0 6.2-2.5-1.6-2.5-3.9 0-6.2zM120 14.2c2.5-2.3 2.5-4.6 0-6.2-2.5 1.6-2.5 3.9 0 6.2zM108 8c3.2-2.7 6.8-2.7 10 0-3.2 2.7-6.8 2.7-10 0zM132 8c-3.2-2.7-6.8-2.7-10 0 3.2 2.7 6.8 2.7 10 0z" fill="currentColor" />
    </svg>
  );
}

function Fleur() {
  return (
    <svg className={styles.fleur} viewBox="0 0 300 30" aria-hidden="true">
      <path d="M20 15H124M176 15H280" stroke="#c4a06a" strokeWidth="1" strokeLinecap="round" />
      <path d="M124 15l5-3 5 3-5 3zM166 15l5-3 5 3-5 3z" fill="#c4a06a" />
      <g fill="currentColor">
        <path d="M150 3c4.6 3.6 5.4 8.6 0 13.4-5.4-4.8-4.6-9.8 0-13.4z" />
        <path d="M148.6 16.2c-4.4-.4-8.6-3.2-9.4-7.2 4.6-.6 8.2 2.2 9.4 7.2zM151.4 16.2c4.4-.4 8.6-3.2 9.4-7.2-4.6-.6-8.2 2.2-9.4 7.2z" />
        <path d="M150 17.2c-2.2 2.8-5.6 3.6-8.6 2.4 1.8-2.6 5.4-3.6 8.6-2.4zM150 17.2c2.2 2.8 5.6 3.6 8.6 2.4-1.8-2.6-5.4-3.6-8.6-2.4z" />
        <circle cx="150" cy="24.5" r="2.2" />
      </g>
    </svg>
  );
}

/** A small dress for the dress-code card (lucide has no dress icon). */
function DressIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor">
      <path d="M9 2h1.6l1.4 2 1.4-2H15l-.6 4.2 1.9 3.3H7.7l1.9-3.3zM7.4 10.6h9.2L21 21.2c-2.6 1-5.6 1.5-9 1.5s-6.4-.5-9-1.5z" />
    </svg>
  );
}

function CeremonyThumb({ ceremony, index }: { ceremony: PreviewCeremony; index: number }) {
  const fallback = CEREMONY_ART[ceremony.key] ?? ART_CYCLE[index % ART_CYCLE.length]!;
  const local = <Image src={fallback} alt="" width={240} height={136} sizes="120px" className={styles.thumb} data-edit="@photo" data-edit-at="corner" />;
  const custom = ceremony.photoUrl || safeWeddingUrl(ceremony.imageUrl);
  return custom ? <WeddingImage src={custom} alt="" width={240} height={136} unoptimized className={styles.thumb} data-edit="@photo" data-edit-at="corner" fallback={local} /> : local;
}

/** What a guest card's heading and text are called in the editor. */
export const GUEST_KEYS: Record<PalaceGuestCard["key"], { title: string; text: string }> = {
  venue: { title: "venueTitle", text: "venueName venueAddress" }, dress: { title: "dressCodeTitle", text: "dressCode" }, gift: { title: "giftTitle", text: "gift" },
  accommodation: { title: "accommodationTitle", text: "accommodation" }, travel: { title: "travelTitle", text: "travel" }, notes: { title: "notesTitle", text: "additionalNotes" },
};

export interface PalaceGuestCard {
  key: "venue" | "dress" | "gift" | "accommodation" | "travel" | "notes";
  title: string;
  lines: (string | null | undefined)[];
  link?: { href: string; label: string } | null;
}

const GUEST_ICONS: Record<PalaceGuestCard["key"], ReactNode> = {
  venue: <MapPin size={24} strokeWidth={2} fill="currentColor" stroke="#fff7ea" aria-hidden="true" />,
  dress: <DressIcon />,
  gift: <Gift size={24} strokeWidth={2} aria-hidden="true" />,
  accommodation: <BedDouble size={24} strokeWidth={2} aria-hidden="true" />,
  travel: <Plane size={24} strokeWidth={2} aria-hidden="true" />,
  notes: <Info size={24} strokeWidth={2} aria-hidden="true" />,
};

export function PalaceV2({
  say, labels, blessing, hashtag, title, bride, groom, intro, date, startAt, venue, artwork, customArtwork, countdown,
  schedule, scheduleTitle, welcome, explore, rsvp, guestTitle, guestCards, closing, children,
}: {
  say: SayWords;
  labels: CountdownLabels;
  blessing?: string;
  /** Shown with a copy button so guests can tag their photos. */
  hashtag?: string;
  title: string;
  bride?: string;
  groom?: string;
  intro: string;
  date: string | null;
  startAt?: string;
  venue?: string | null;
  artwork: string;
  customArtwork?: string;
  countdown: { date: string; title: string } | null;
  schedule: PreviewCeremony[];
  scheduleTitle: string;
  welcome: { title: string; message?: string | null; brideParents?: string; groomParents?: string } | null;
  explore: { href: string; label: string } | null;
  rsvp: boolean;
  guestTitle: string;
  guestCards: PalaceGuestCard[];
  closing?: string;
  /** RSVP, guest tools, gallery… — shown inside the frame, before the closing. */
  children?: ReactNode;
}) {
  const families = welcome && (welcome.brideParents || welcome.groomParents);
  return (
    <div className={styles.frame}>
      <FallingPetals />
      <PalaceReveal>
      <span className={styles.cornerSprig} aria-hidden="true" />
      <header className={styles.hero} data-edit-section="hero">
        <div className={styles.art}>
          {customArtwork ? (
            <WeddingImage data-edit="@artwork" data-edit-at="corner" src={customArtwork} width={1440} height={960} unoptimized sizes="(min-width: 760px) 600px, 100vw" alt="Couple wedding artwork"
              className={styles.artImage} fallback={<span className={styles.artFallback} aria-hidden="true" />} />
          ) : (
            <Image data-edit="@artwork" data-edit-at="corner" src={artwork} width={1440} height={960} priority sizes="(min-width: 760px) 600px, 100vw"
              alt={artwork.endsWith("/palace-3d/scene.webp") ? "Wedding mandap of roses and marigolds in a palace courtyard" : "Illustrated Punjabi wedding couple"} className={styles.artImage} />
          )}
          <span data-edit="floraArt" data-edit-at="corner" className={`${styles.flora} ${styles.floraTopLeft}`} aria-hidden="true" />
          <span className={`${styles.flora} ${styles.floraLeft}`} aria-hidden="true" />
          <span className={`${styles.flora} ${styles.floraTopRight}`} aria-hidden="true" />
          <span className={`${styles.flora} ${styles.floraBottomLeft}`} aria-hidden="true" />
          <span className={`${styles.flora} ${styles.floraBottomRight}`} aria-hidden="true" />
        </div>
        <div className={styles.invite}>
          <BlessingLine text={blessing} />
          {intro && <p data-edit="heroIntro" className={styles.intro}>{intro}</p>}
          <Flourish />
          <h1 data-reveal data-edit="@names" id="punjabi-wedding-title" tabIndex={-1}>
            {bride && groom ? <><span>{bride} &amp;</span> <span>{groom}</span></> : title}
          </h1>
          {date && (
            <p data-reveal className={styles.datePill}>
              <CalendarDays size={18} strokeWidth={1.8} aria-hidden="true" /> <time data-edit="startAt coverDate dateFormat" dateTime={startAt}>{date}</time>
            </p>
          )}
          {venue && <p data-reveal data-edit="venueName" className={styles.venue}><MapPin size={15} strokeWidth={2.4} aria-hidden="true" /> {venue}</p>}
          <Flourish className={styles.flourishSmall} />
        </div>
      </header>

      {countdown && <PalaceCountdown labels={labels} date={countdown.date} title={countdown.title} />}

      {(schedule.length > 0 || welcome) && (
        <div className={`${styles.pair} ${schedule.length && welcome ? "" : styles.pairSingle}`}>
          {schedule.length > 0 && (
            <section data-reveal id="ceremonies" className={`${styles.card} ${styles.ceremonies}`}>
              <h2 data-edit="scheduleTitle">{scheduleTitle}</h2>
              <ol>
                {schedule.map((ceremony, index) => (
                  <li key={ceremony.key} data-ceremony={index}>
                    <CeremonyThumb ceremony={ceremony} index={index} />
                    <div>
                      {ceremony.name && <h3 data-edit="@name">{ceremony.name}</h3>}
                      {ceremony.time && <p data-edit="@time"><MapPin size={13} strokeWidth={0} fill="currentColor" aria-hidden="true" /> {shortCeremonyTime(ceremony.time)}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {welcome && (
            <section data-reveal id="welcome" className={`${styles.card} ${styles.welcome}`}>
              <h2 data-edit="welcomeTitle">{welcome.title}</h2>
              {welcome.message && <p data-edit="wishMessage" className={styles.message}>{welcome.message}</p>}
              {families && (
                <div className={styles.families}>
                  <Flourish className={styles.flourishWide} />
                  {welcome.brideParents && <div className={styles.family}><h3 data-edit="@names">{bride || "Bride"}</h3><p data-edit="brideParents wDaughterOf">{say("wDaughterOf")} {welcome.brideParents}</p></div>}
                  {welcome.brideParents && welcome.groomParents && <span className={styles.divot} aria-hidden="true" />}
                  {welcome.groomParents && <div className={styles.family}><h3 data-edit="@names">{groom || "Groom"}</h3><p data-edit="groomParents wSonOf">{say("wSonOf")} {welcome.groomParents}</p></div>}
                </div>
              )}
              {(explore || rsvp) && (
                <nav className={styles.actions} aria-label="Wedding invitation">
                  {explore && <a data-edit="exploreLabel" className={styles.explore} href={explore.href}>{explore.label} <ArrowRight size={16} aria-hidden="true" /></a>}
                  {rsvp && <a className={`${styles.explore} ${styles.exploreQuiet}`} href="#rsvp">RSVP</a>}
                </nav>
              )}
            </section>
          )}
        </div>
      )}

      {guestCards.length > 0 && (
        <section id="guest-details" className={styles.guests}>
          <h2 data-reveal data-edit="guestDetailsTitle">{guestTitle}</h2>
          <ul>
            {guestCards.map((card, index) => (
              <li data-reveal key={card.key} className={styles.guestCard} style={{ transitionDelay: `${(index % 3) * 120}ms` }}>
                <span className={styles.guestIcon}>{GUEST_ICONS[card.key]}</span>
                <h3 data-edit={GUEST_KEYS[card.key].title}>{card.title}</h3>
                {card.lines.filter(Boolean).map((line) => <p key={line} data-edit={GUEST_KEYS[card.key].text}>{line}</p>)}
                {card.link && <a data-edit="directionsLabel venueMap" href={card.link.href} target="_blank" rel="noreferrer">{card.link.label} <span aria-hidden="true">→</span></a>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {hashtag && (
        <section data-reveal id="hashtag" className={styles.hashtagCard}>
          <h2 data-edit="wTagLine">{say("wTagLine")}</h2>
          <CopyHashtag hashtag={hashtag} hint={say("wCopy")} />
        </section>
      )}

      {children && <div className={styles.extras}>{children}</div>}

      <section id="closing" data-edit="sceneArt" data-edit-at="corner" className={styles.closing}>
        {[false, true].map((mirrored) => (
          <span key={String(mirrored)} className={mirrored ? styles.mirror : undefined} aria-hidden="true">
            <span className={`${styles.flora} ${styles.floraSide}`} />
            <span className={`${styles.flora} ${styles.floraFoot}`} />
          </span>
        ))}
        {closing && <p data-reveal data-edit="closing">{closing}</p>}
        <h2 data-reveal data-edit="@names">{title}</h2>
        <Fleur />
      </section>
      </PalaceReveal>
    </div>
  );
}
