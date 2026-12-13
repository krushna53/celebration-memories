import Image from "next/image";
import Link from "next/link";
import { Camera, MapPin, Monitor, Share2 } from "lucide-react";

import { SiteShell } from "@/components/layout/site-shell";
import { PageViewBeacon } from "@/features/analytics/page-view-beacon";
import { GallerySectionServer } from "@/features/gallery/gallery-section-server";
import { MemoryWallSection } from "@/features/memory-wall/memory-wall-section";
import { PublicRsvpForm } from "@/features/rsvp/public-rsvp-form";
import { PUNJABI_DEMO_SLUG, resolveWeddingOpeningStyle } from "@/features/client-access/wedding-fields";
import { buildMapsEmbedUrl, buildMapsSearchUrl, resolveVenueMapLinks } from "@/lib/maps";
import { supabaseServer } from "@/lib/supabase/server";
import { weddingSchedule } from "@/features/wedding-preview/model";
import { SITE_URL } from "@/lib/constants";
import { computeRsvpPrice } from "@/lib/rsvp-pricing";
import type { BirthdayTemplateProps } from "@/lib/templates";
import { formatEventDate } from "@/lib/timezone";
import { getEventWhatsAppSettings } from "@/services/whatsapp";
import { getRsvpConfig } from "@/services/rsvp-config";
import { TemplateThemeWrapper } from "@/templates/shared/template-theme-wrapper";
import type { EventRecord } from "@/types/event";
import { OpeningIntro } from "./opening-intro";
import { WeddingCountdown } from "./countdown";
import { punjabiWeddingTheme } from "./theme";
import styles from "./wedding.module.css";
import layouts from "./wedding-layouts.module.css";

async function WeddingRsvp({ event, title }: { event: EventRecord; title: string }) {
  const [rsvpConfig, whatsapp] = await Promise.all([getRsvpConfig(event.id), getEventWhatsAppSettings(event.id)]);
  return (
    <section className={styles.rsvp} id="rsvp">
      <h2>{title}</h2>
      <PublicRsvpForm eventSlug={event.slug} eventId={event.id} honoreeName={event.honoreeName}
        rsvpPrice={computeRsvpPrice(event)} rsvpConfig={rsvpConfig} whatsappOptIn={whatsapp.enabled} />
    </section>
  );
}

export default async function PunjabiWedding({ event, displayData, galleryPhotos, preview = false }: BirthdayTemplateProps & { preview?: boolean }) {
  const design = event?.designConfig ?? {};
  const demo = event?.slug === PUNJABI_DEMO_SLUG;
  const guestUser = demo && !preview ? (await (await supabaseServer()).auth.getUser()).data.user : null;
  const hideHeader = demo && (!guestUser || guestUser.is_anonymous);
  const customArtwork = preview ? design.localPreviewArtwork : undefined;
  const showCaricature = demo && (customArtwork || design.coupleCaricature !== "none");
  const caricature = customArtwork || (design.coupleCaricature === "without-turban"
    ? "/punjabi-wedding/couple-caricature-without-turban.webp"
    : "/punjabi-wedding/couple-caricature.webp");
  const opening = resolveWeddingOpeningStyle(design.openingStyle, demo);
  const seal = design.sealMonogram?.trim() || [design.bride, design.groom]
    .map((name) => name?.trim().match(/\p{L}|\p{N}/u)?.[0]?.toUpperCase())
    .filter(Boolean)
    .join(" & ");
  const title = [design.bride, design.groom].filter(Boolean).join(" & ") || event?.honoreeName || displayData.honoreeName;
  const path = event ? `/events/${encodeURIComponent(event.slug)}` : null;
  const heroIntro = design.heroIntro || (event?.hostedBy ? `${event.hostedBy} invite you to celebrate` : "");
  const date = event && !event.datePollOpen ? formatEventDate(event.startAt, event.timezone) : null;
  const publicRsvp = !demo && event?.publicRsvpEnabled && event.pageStatus === "published";
  const showGallery = !demo && design.gallery !== "false";
  const share = path && design.whatsapp !== "false"
    ? `https://wa.me/?text=${encodeURIComponent(`${design.shareMessage || `You’re invited to ${event?.eventTitle || title}.`} ${new URL(path, SITE_URL).href}`)}`
    : null;
  const schedule = weddingSchedule(design);
  const layout = design.weddingTheme === "editorial" ? layouts.editorial
    : design.weddingTheme === "phulkari" ? layouts.phulkari
    : design.weddingTheme === "cinematic" ? layouts.cinematic : design.weddingTheme === "royal" ? layouts.royal : "";
  const mapQuery = event?.venueAddress?.trim() || event?.venueName?.trim();
  const mapLinks = resolveVenueMapLinks(event?.mapsUrl ?? null, event?.mapsEmbedUrl ?? null);
  const directions = mapLinks.mapsUrl && /^https?:\/\//i.test(mapLinks.mapsUrl)
    ? mapLinks.mapsUrl : mapQuery ? buildMapsSearchUrl(mapQuery) : null;
  const mapEmbed = mapLinks.mapsEmbedUrl && /^https:\/\/(?:www\.|maps\.)?google\.com\/maps(?:[/?]|$)/i.test(mapLinks.mapsEmbedUrl)
    ? mapLinks.mapsEmbedUrl : mapQuery ? buildMapsEmbedUrl(mapQuery) : null;
  const showVenue = event?.venueName || event?.venueAddress || directions;
  const showGuestTools = !demo && path && (event?.publicMemoriesEnabled || showGallery || design.display !== "false" || share);
  const navLinks = [
    ...(schedule.length ? [{ label: "Schedule", href: "#ceremonies" }] : []),
    ...(showVenue || event?.dressCode || design.gift || event?.additionalNotes ? [{ label: "Guest details", href: "#guest-details" }] : []),
    ...(publicRsvp ? [{ label: "RSVP", href: "#rsvp" }] : []),
    ...(showGuestTools ? [{ label: "Memories", href: "#share-celebration" }] : []),
  ];

  return (
    <TemplateThemeWrapper theme={punjabiWeddingTheme} overrides={event?.themeOverrides}>
      <SiteShell honoreeName={title} navLinks={navLinks} homeHref={path ?? "/"} footerVariant="minimal" hideFooter={demo} hideChatWidget={demo} hideNavbar={hideHeader}>
        <div className={`${styles.site} ${layout} ${layouts.custom} ${demo ? styles.floralDemo : ""}`}
          data-palette={design.weddingPalette} data-typography={design.weddingTypography} data-decoration={design.weddingDecoration}>
          {opening !== "none" && <OpeningIntro mode={opening} title={title} seal={seal} musicUrl={design.invitationAudio === "off" ? null : design.invitationAudio || "/punjabi-wedding/wedding-music.mp3"} />}
          {!preview && event && event.pageStatus === "published" && <PageViewBeacon eventId={event.id} page="landing" />}
          <header className={showCaricature ? `${styles.hero} ${styles.portraitHero}` : styles.hero}>
            {showCaricature && <Image src={caricature} width={1440} height={960} priority={!customArtwork} unoptimized={Boolean(customArtwork)} sizes="100vw"
              alt={customArtwork ? "Custom couple caricature" : "Hand-drawn caricature of the fictional Punjabi wedding couple"} className={styles.portrait} />}
            <div className={styles.invite}>
              {heroIntro && <p className={styles.hosts}>{heroIntro}</p>}
              <h1 id="punjabi-wedding-title" tabIndex={-1}>{title}</h1>
              {date && <time dateTime={event?.startAt}>{date}</time>}
              {design.hashtag && <p className={styles.hashtag}>{design.hashtag}</p>}
              {(schedule.length > 0 || publicRsvp) && (
                <nav aria-label="Wedding invitation" className={styles.nav}>
                  {schedule.length > 0 && <a href="#ceremonies">Wedding schedule</a>}
                  {publicRsvp && <a href="#rsvp">RSVP</a>}
                </nav>
              )}
            </div>
          </header>
          {(event?.wishMessage || design.brideParents || design.groomParents) && (
            <section id="welcome" className={styles.welcome}>
              <p className={styles.kicker}>With the blessings of our families</p>
              <h2>{design.welcomeTitle || "Welcome to our wedding"}</h2>
              {event?.wishMessage && <p className={styles.prose}>{event.wishMessage}</p>}
              <div className={styles.families}>
                {design.brideParents && <div><h3>{design.bride || "Bride"}</h3><p>Daughter of {design.brideParents}</p></div>}
                {design.groomParents && <div><h3>{design.groom || "Groom"}</h3><p>Son of {design.groomParents}</p></div>}
              </div>
            </section>
          )}
          {event && date && design.countdown !== "false" && <WeddingCountdown date={event.startAt} title={design.countdownTitle || "Counting down to the wedding"} />}
          {schedule.length > 0 && (
            <section className={styles.schedule} id="ceremonies">
              <p className={styles.kicker}>The wedding weekend</p>
              <h2>{design.scheduleTitle || "Ceremonies & celebrations"}</h2>
              <ol className={styles.ceremonies}>
                {schedule.map(({ key, name, time, venue, details }) => (
                  <li key={key}>
                    {time && <p className={styles.ceremonyTime}>{time}</p>}
                    <h3>{name}</h3>
                    {venue && <p className={styles.venue}><MapPin size={15} aria-hidden="true" /> {venue}</p>}
                    {details && <p className={styles.prose}>{details}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}
          {(showVenue || event?.dressCode || design.gift || event?.additionalNotes) && (
            <section className={styles.details} id="guest-details">
              <h2>For our guests</h2>
              <div className={styles.detailGrid}>
                {showVenue && <div><h3>Venue & directions</h3><p>{event?.venueName}</p>
                  <p className={styles.prose}>{event?.venueAddress}</p>
                  {directions && <a href={directions} target="_blank" rel="noreferrer">Open Google Maps</a>}
                </div>}
                {event?.dressCode && <div><h3>Dress code</h3><p className={styles.prose}>{event.dressCode}</p></div>}
                {design.gift && <div><h3>Gift preferences</h3><p className={styles.prose}>{design.gift}</p></div>}
                {event?.additionalNotes && <div><h3>Good to know</h3><p className={styles.prose}>{event.additionalNotes}</p></div>}
              </div>
              {mapEmbed && (
                <iframe className={styles.venueMap} src={mapEmbed} title={`Google Map for ${event?.venueName || "the wedding venue"}`}
                  loading="lazy" referrerPolicy={preview ? "no-referrer" : "no-referrer-when-downgrade"} allowFullScreen />
              )}
            </section>
          )}
          {event && publicRsvp && <WeddingRsvp event={event} title={design.rsvpTitle || "Will you join us?"} />}
          {path && event && showGuestTools && (
            <section className={styles.guestTools} id="share-celebration">
              <h2>{design.memoriesTitle || "Share the celebration"}</h2>
              <div className={styles.links}>
                {event.publicMemoriesEnabled && <Link href={`${path}/memories`}><Camera size={18} /> {design.uploadLabel || "Share photos & videos"}</Link>}
                {showGallery && <Link href={`${path}/gallery`}>{design.galleryLabel || "Memories gallery"}</Link>}
                {design.display !== "false" && <Link href={`${path}/display`}><Monitor size={18} /> {design.displayLabel || "Big-screen display"}</Link>}
                {share && <a href={share} target="_blank" rel="noreferrer"><Share2 size={18} /> Share on WhatsApp</a>}
              </div>
            </section>
          )}
          {event && showGallery && (
            <>
              <GallerySectionServer eventId={event.id} eventSlug={event.slug} photos={galleryPhotos} chapterTitles={event.galleryChapterTitles} />
              <MemoryWallSection eventId={event.id} eventSlug={event.slug} publicMemoriesEnabled={event.publicMemoriesEnabled} category={event.category} />
            </>
          )}
          {design.closing && <section id="closing" className={styles.closing}><p className={styles.prose}>{design.closing}</p><h2>{title}</h2></section>}
        </div>
      </SiteShell>
    </TemplateThemeWrapper>
  );
}
