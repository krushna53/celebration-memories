import Image from "next/image";
import type { ReactNode } from "react";
import { ArrowRight, BedDouble, CalendarDays, Gift, Info, MapPin, Plane } from "lucide-react";

import { safeWeddingUrl, type PreviewCeremony } from "@/lib/wedding-content";
import { CopyHashtag, PalaceReveal, SectionPetals } from "./palace-v2-motion";
import type { PalaceGuestCard } from "./palace-v2";
import { PhulkariCountdown } from "./phulkari-v2-countdown";
import { Medallion, Ornament } from "./phulkari-v2-ornaments";
import { BlessingLine } from "./wedding-extras";
import { WeddingImage } from "./wedding-image";
import styles from "./phulkari-v2.module.css";

/**
 * Punjabi Phulkari v2 (wedding theme "phulkariV2"): the couple framed by phulkari drapes and tassels,
 * a scalloped invitation card wrapped in flowers, the countdown on a magenta band, stitched ceremony
 * and guest cards, and a magenta closing. Same event data as every other wedding theme; soft petals
 * (the Aanchal ones) drift down as each section comes into view.
 */

const CEREMONY_ART: Record<string, string> = {
  mehendi: "/punjabi-wedding/phulkari-detail.webp",
  sagan: "/punjabi-wedding/phulkari-decor.webp",
  haldi: "/punjabi-wedding/openings/phulkari.webp",
  sangeet: "/punjabi-wedding/phulkari-detail.webp",
  baraat: "/punjabi-wedding/openings/curtain-phulkari.webp",
  anand: "/punjabi-wedding/palace.webp",
  reception: "/punjabi-wedding/phulkari-decor.webp",
};
const ART_CYCLE = Object.values(CEREMONY_ART);

/** A small dress for the dress-code card (lucide has no dress icon). */
function DressIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="currentColor">
      <path d="M9 2h1.6l1.4 2 1.4-2H15l-.6 4.2 1.9 3.3H7.7l1.9-3.3zM7.4 10.6h9.2L21 21.2c-2.6 1-5.6 1.5-9 1.5s-6.4-.5-9-1.5z" />
    </svg>
  );
}

const GUEST_ICONS: Record<PalaceGuestCard["key"], ReactNode> = {
  venue: <MapPin size={26} strokeWidth={2} aria-hidden="true" />,
  dress: <DressIcon />,
  gift: <Gift size={26} strokeWidth={2} aria-hidden="true" />,
  accommodation: <BedDouble size={26} strokeWidth={2} aria-hidden="true" />,
  travel: <Plane size={26} strokeWidth={2} aria-hidden="true" />,
  notes: <Info size={26} strokeWidth={2} aria-hidden="true" />,
};

function CeremonyPhoto({ ceremony, index }: { ceremony: PreviewCeremony; index: number }) {
  const fallback = CEREMONY_ART[ceremony.key] ?? ART_CYCLE[index % ART_CYCLE.length]!;
  const local = <Image src={fallback} alt="" width={280} height={360} sizes="160px" className={styles.ceremonyPhoto} />;
  const custom = safeWeddingUrl(ceremony.imageUrl);
  return custom ? <WeddingImage src={custom} alt="" width={280} height={360} unoptimized className={styles.ceremonyPhoto} fallback={local} /> : local;
}

/** The invitation card's outline: cusped corners, a gentle rise at the top centre, a double gold line. */
const CARD_PATH = "M7 4H38C44 4 46 0 50 0S56 4 62 4H93A7 7 0 0 0 100 11V94A6 6 0 0 0 94 100H6A6 6 0 0 0 0 94V11A7 7 0 0 0 7 4Z";
function CardFrame() {
  return (
    <svg className={styles.cardFrame} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id="pv-card-fill" cx="50%" cy="35%" r="75%">
          <stop offset="0" stopColor="#fffaf0" /><stop offset=".6" stopColor="#fff4de" /><stop offset="1" stopColor="#fbe5bd" />
        </radialGradient>
      </defs>
      <path d={CARD_PATH} fill="url(#pv-card-fill)" stroke="#d9a441" strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
      <path d={CARD_PATH} transform="translate(2.2 2.4) scale(.956 .952)" fill="none" stroke="#d9a441" strokeOpacity=".6" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A section title between two flourishes, with a phulkari flower at each end. */
function Title({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div className={styles.titleRow} data-reveal data-reveal-style="title">
      <Ornament className={styles.mirror} />
      <h2 id={id}>{children}</h2>
      <Ornament />
    </div>
  );
}

export function PhulkariV2({
  blessing, hashtag, title, bride, groom, intro, date, startAt, artwork, customArtwork, countdown,
  schedule, scheduleTitle, welcome, explore, rsvp, guestTitle, guestCards, map, closing, children,
}: {
  blessing?: string;
  hashtag?: string;
  title: string;
  bride?: string;
  groom?: string;
  intro: string;
  date: string | null;
  startAt?: string;
  artwork: string;
  customArtwork?: string;
  countdown: { date: string; title: string } | null;
  schedule: PreviewCeremony[];
  scheduleTitle: string;
  welcome: { kicker: string; title: string; message?: string | null; brideParents?: string; groomParents?: string } | null;
  explore: { href: string; label: string } | null;
  rsvp: boolean;
  guestTitle: string;
  guestCards: PalaceGuestCard[];
  map: { src: string; title: string } | null;
  closing?: string;
  /** RSVP, guest tools, gallery… — before the closing. */
  children?: ReactNode;
}) {
  const families = welcome && (welcome.brideParents || welcome.groomParents);
  const rise = (step: number) => ({ "data-reveal": "", style: { transitionDelay: `${step * 140}ms` } });
  return (
    <div className={styles.page}>
      <PalaceReveal>
        <header className={styles.hero}>
          <SectionPetals loop art="garden" />
          <div className={styles.couple}>
            {customArtwork ? (
              <WeddingImage src={customArtwork} width={1440} height={960} unoptimized sizes="(min-width: 760px) 760px, 100vw" alt="Couple wedding artwork"
                className={styles.coupleImage} fallback={<span className={styles.coupleFallback} aria-hidden="true" />} />
            ) : (
              <Image src={artwork} width={1440} height={960} priority sizes="(min-width: 760px) 760px, 100vw"
                alt="Illustrated Punjabi wedding couple in phulkari" className={styles.coupleImage} />
            )}
          </div>
          <span className={`${styles.flowerBed} ${styles.bedLeft}`} aria-hidden="true" />
          <span className={`${styles.flowerBed} ${styles.bedRight}`} aria-hidden="true" />
          <div className={styles.card}>
            <CardFrame />
            <BlessingLine text={blessing} />
            {intro && <p {...rise(0)} className={styles.intro}>{intro}</p>}
            <h1 {...rise(1)} data-reveal-style="title" id="punjabi-wedding-title" tabIndex={-1}>
              {bride && groom ? <><span>{bride} &amp;</span> <span>{groom}</span></> : title}
            </h1>
            {date && <p {...rise(2)} className={styles.date}><CalendarDays size={19} aria-hidden="true" /> <time dateTime={startAt}>{date}</time></p>}
            {hashtag && <div {...rise(3)}><CopyHashtag hashtag={hashtag} className={styles.tag} /></div>}
            {(explore || rsvp) && (
              <nav {...rise(4)} className={styles.actions} aria-label="Wedding invitation">
                {explore && <a href={explore.href}>{explore.label} <ArrowRight size={16} aria-hidden="true" /></a>}
                {rsvp && <a className={styles.quiet} href="#rsvp">RSVP</a>}
              </nav>
            )}
          </div>
        </header>

        {countdown && <PhulkariCountdown date={countdown.date} title={countdown.title} />}

        {welcome && (
          <section id="welcome" className={`${styles.section} ${styles.welcome}`}>
            <SectionPetals />
            <p data-reveal data-reveal-style="zoom" className={styles.kicker}>{welcome.kicker}</p>
            <h2 data-reveal data-reveal-style="title">{welcome.title}</h2>
            {welcome.message && <p data-reveal className={styles.message}>{welcome.message}</p>}
            {families && (
              <div className={styles.families}>
                {welcome.brideParents && <div data-reveal data-reveal-style="left"><h3>{bride || "Bride"}</h3><p>Daughter of {welcome.brideParents}</p></div>}
                {welcome.groomParents && <div data-reveal data-reveal-style="right"><h3>{groom || "Groom"}</h3><p>Son of {welcome.groomParents}</p></div>}
              </div>
            )}
          </section>
        )}

        {schedule.length > 0 && (
          <section id="ceremonies" className={styles.section}>
            <SectionPetals />
            <div className={styles.cartouche} data-reveal data-reveal-style="title">
              <Medallion /><h2>{scheduleTitle}</h2><Medallion />
            </div>
            <ol className={styles.ceremonies}>
              {schedule.map((ceremony, index) => (
                <li key={ceremony.key} data-reveal data-reveal-style="unveil" style={{ transitionDelay: `${(index % 3) * 120}ms` }}>
                  <CeremonyPhoto ceremony={ceremony} index={index} />
                  <div>
                    {ceremony.name && <h3>{ceremony.name}</h3>}
                    {ceremony.time && <p className={styles.meta}><CalendarDays size={15} aria-hidden="true" /> {ceremony.time}</p>}
                    {ceremony.venue && <p className={styles.meta}><MapPin size={15} aria-hidden="true" /> {ceremony.venue}</p>}
                    {ceremony.details && <p className={styles.details}>{ceremony.details}</p>}
                    {ceremony.dressCode && <p className={styles.details}><strong>Dress code</strong> {ceremony.dressCode}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {(guestCards.length > 0 || map) && (
          <section id="guest-details" className={styles.section}>
            <SectionPetals />
            <Title>{guestTitle}</Title>
            {guestCards.length > 0 && (
              <ul className={styles.guests}>
                {guestCards.map((card, index) => (
                  <li key={card.key} data-reveal data-reveal-style="unveil" style={{ transitionDelay: `${(index % 3) * 120}ms` }}>
                    <span className={styles.guestIcon}>{GUEST_ICONS[card.key]}</span>
                    <h3>{card.title}</h3>
                    {card.lines.filter(Boolean).map((line) => <p key={line}>{line}</p>)}
                    {card.link && <a href={card.link.href} target="_blank" rel="noreferrer">{card.link.label} <span aria-hidden="true">→</span></a>}
                  </li>
                ))}
              </ul>
            )}
            {map && <iframe data-reveal className={styles.map} src={map.src} title={map.title} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />}
          </section>
        )}

        {children && <div className={styles.extras}>{children}</div>}

        <section id="closing" className={styles.closing}>
          <SectionPetals />
          {closing && <p data-reveal>{closing}</p>}
          <h2 data-reveal data-reveal-style="title">{title}</h2>
          <div className={styles.closingFlourish}><Ornament className={styles.mirror} /><Medallion /><Ornament /></div>
          {hashtag && (
            <div data-reveal className={styles.closingTag}>
              <p>Tag your photos and be part of our story</p>
              <CopyHashtag hashtag={hashtag} className={styles.tag} />
            </div>
          )}
        </section>
      </PalaceReveal>
    </div>
  );
}
