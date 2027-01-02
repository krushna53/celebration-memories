import type { CSSProperties } from "react";
import Link from "next/link";
import { Camera, Monitor, Share2 } from "lucide-react";

import { SiteShell } from "@/components/layout/site-shell";
import { PageViewBeacon } from "@/features/analytics/page-view-beacon";
import { GallerySectionServer } from "@/features/gallery/gallery-section-server";
import { MemoryWallSection } from "@/features/memory-wall/memory-wall-section";
import { PublicRsvpForm } from "@/features/rsvp/public-rsvp-form";
import { PALACE_3D_OPENING, PUNJABI_DEMO_SLUG, type WeddingMediaSlot, isWeddingTheme, resolveWeddingOpeningStyle } from "@/features/client-access/wedding-fields";
import { buildMapsEmbedUrl, buildMapsSearchUrl, resolveVenueMapLinks } from "@/lib/maps";
import { supabaseServer } from "@/lib/supabase/server";
import { safeWeddingUrl, weddingSchedule } from "@/lib/wedding-content";
import { SITE_URL } from "@/lib/constants";
import { ceremonyPhotoSlots, storyPhotoSlots, wordsFor } from "@/lib/wedding-parts";
import { computeRsvpPrice } from "@/lib/rsvp-pricing";
import type { BirthdayTemplateProps } from "@/lib/templates";
import { formatEventDate } from "@/lib/timezone";
import { getEventWhatsAppSettings } from "@/services/whatsapp";
import { getRsvpConfig } from "@/services/rsvp-config";
import { TemplateThemeWrapper } from "@/templates/shared/template-theme-wrapper";
import type { EventRecord } from "@/types/event";
import { OpeningIntro } from "./opening-intro";
import { publicMediaUrl } from "@/services/uploads";
import { weddingThemeRegistry } from "@/lib/wedding-themes";
import { hiddenWeddingSections } from "@/lib/wedding-sections";
import { WeddingHero } from "./wedding-hero";
import { WeddingMedia } from "./wedding-extras";
import { formatWeddingDate } from "@/features/wedding-preview/model";
import { WeddingEventTimeline } from "./wedding-timeline";
import { WeddingCountdown, type CountdownLabels } from "./countdown";
import { PalaceV2, type PalaceGuestCard } from "./palace-v2";
import { PhulkariV2 } from "./phulkari-v2";
import { RajasthaniV6 } from "./rajasthani-v6";
import { ChristianV4 } from "./christian-v4";
import { MaharashtrianV6 } from "./maharashtrian-v6";
import { CopyHashtag, PalaceReveal, SectionPetals } from "./palace-v2-motion";
import { weddingPlatformTheme } from "./theme";
import { RegionalInviteFrame } from "./regional-invite-frame";
import { regionalInviteTheme } from "@/lib/wedding-regional-themes";
import { getEventWhatsAppContact } from "@/services/event-extras";
import styles from "./wedding.module.css";
import layouts from "./wedding-layouts.module.css";
import palaceStyles from "./palace-v2.module.css";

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

export default async function PunjabiWedding({ event, displayData, galleryPhotos, preview = false, autoPreviewOpening = false, editor }: BirthdayTemplateProps & { preview?: boolean; autoPreviewOpening?: boolean; /** In the editor's preview: the page itself, or its opening still to be opened. */ editor?: "page" | "opening" }) {
  const design = event?.designConfig ?? {};
  const demo = event?.slug === PUNJABI_DEMO_SLUG;
  // Sections the couple hid in Event Settings (lib/wedding-sections.ts)
  const hidden = hiddenWeddingSections(event?.sectionConfig);
  const showCountdown = !hidden.has("countdown") && event && !event.datePollOpen && design.countdown !== "false";
  const guestUser = demo && !preview ? (await (await supabaseServer()).auth.getUser()).data.user : null;
  const hideHeader = demo && (!guestUser || guestUser.is_anonymous);
  // A couple's paid invitation (guided wedding) looks exactly like the design they previewed on the demo.
  const catalogueLook = demo || design.guidedWedding === "true";
  const selectedTheme = isWeddingTheme(design.weddingTheme) ? design.weddingTheme : demo ? "royal" : null;
  const layout = selectedTheme ? layouts[selectedTheme] ?? "" : "";
  // The words no form field covers, the couple's own or the design's (lib/wedding-parts.ts)
  const say = wordsFor(selectedTheme, design);
  const countdownWords: CountdownLabels = { days: say("wDays"), hours: say("wHours"), minutes: say("wMinutes"), seconds: say("wSeconds") };
  const composition = selectedTheme ? weddingThemeRegistry[selectedTheme].composition : null;
  // Royal Punjabi Palace v2: its own one-card layout (palace-v2.tsx) instead of the shared sections
  const palace = composition === "palace-card";
  // Punjabi Phulkari v2: its own layout too (phulkari-v2.tsx)
  const phulkariV2 = composition === "phulkari-card";
  // Royal Rajasthani: its own layout too (rajasthani-v6.tsx), with its own palace-gate intro
  const rajasthaniV6 = composition === "rajasthani-card";
  // Christian Elegance: its own layout too (christian-v4.tsx), with its own ribbon-tied card intro
  const christianV4 = composition === "christian-card";
  // Maharashtrian Tradition: its own layout too (maharashtrian-v6.tsx), with its own antarpat intro
  const maharashtrianV6 = composition === "maharashtrian-card";
  // Designs that bring their own intro, layout and type (the shared layout classes and palette settings stay off)
  const ownDesign = rajasthaniV6 || christianV4 || maharashtrianV6;
  // Royal Punjabi Palace: text fades up on scroll and petals fall (palace-v2-motion.tsx).
  const royalMotion = selectedTheme === "royal" && !palace;
  // Phulkari gets the same reveal and petals, in its own colours (magenta, marigold, yellow).
  const animated = royalMotion || (selectedTheme === "phulkari" && !palace);
  const illustratedTheme = composition === "illustrated-arch" || palace;
  const customArtwork = (preview ? design.localPreviewArtwork : undefined) || safeWeddingUrl(design.heroImage)
    || (design.heroStoragePath ? publicMediaUrl("gallery", design.heroStoragePath) : undefined);
  const artworkChoice = design.coupleCaricature || "theme-default";
  const showCaricature = Boolean(customArtwork) || (catalogueLook && (artworkChoice === "with-turban" || artworkChoice === "without-turban"
    || (artworkChoice === "theme-default" && illustratedTheme)));
  const caricature = customArtwork || (artworkChoice === "without-turban"
    ? "/punjabi-wedding/couple-caricature-without-turban.webp"
    : selectedTheme === "phulkari" ? "/punjabi-wedding/phulkari-couple.webp"
      : "/punjabi-wedding/couple-caricature.webp");
  const countdownArtwork = event && showCountdown
    ? <WeddingCountdown labels={countdownWords} date={event.startAt} title={design.countdownTitle || "Counting down to the wedding"} /> : null;
  const opening = resolveWeddingOpeningStyle(design.openingStyle, catalogueLook);
  // after the photo-real palace film the page shows the same palace, unless the couple chose a drawn couple or their own photo
  const palace3d = opening === PALACE_3D_OPENING && !customArtwork && artworkChoice === "theme-default";
  const seal = design.sealMonogram?.trim() || [design.bride, design.groom]
    .map((name) => name?.trim().match(/\p{L}|\p{N}/u)?.[0]?.toUpperCase())
    .filter(Boolean)
    .join(" & ");
  const title = [design.bride, design.groom].filter(Boolean).join(" & ") || event?.honoreeName || displayData.honoreeName;
  const path = event ? `/events/${encodeURIComponent(event.slug)}` : null;
  const heroIntro = design.heroIntro || (event?.hostedBy ? `${event.hostedBy} invite you to celebrate` : "");
  const coverDate = design.coverDate?.trim() || (event && !event.datePollOpen ? formatWeddingDate(event.startAt, event.timezone, design.dateFormat) : undefined);
  const date = coverDate ?? (event && !event.datePollOpen ? formatEventDate(event.startAt, event.timezone) : null);
  const blessing = design.blessing?.trim() || undefined;
  /** A file the couple added in the editor; the one just picked shows in the preview before it is saved. */
  const added = (slot: WeddingMediaSlot) => {
    if (design[slot] !== "on") return undefined;
    if (preview && design[`${slot}Local`]) return design[`${slot}Local`];
    const ref = /^media:(gallery|audio)\/(.+)$/.exec(design[`${slot}Path`] ?? "");
    return ref ? publicMediaUrl(ref[1]!, ref[2]!) : undefined;
  };
  const sceneArt = added("sceneArt"), floraArt = added("floraArt");
  const ownArt = { ...(sceneArt ? { "--scene": `url("${sceneArt}")` } : {}), ...(floraArt ? { "--flora": `url("${floraArt}")` } : {}) } as CSSProperties;
  const venuePhoto = added("venuePhoto"), closingPhoto = added("closingPhoto"), closingVideo = added("closingVideo");
  const openingVideo = added("openingVideo"), openingVideoWide = added("openingVideoWide");
  const wideClosing = design.closingLayout === "bleed";
  const publicRsvp = !preview && !hidden.has("rsvp") && (!demo || design.weddingRsvp === "true") && event?.publicRsvpEnabled && event.pageStatus === "published";
  const showGallery = (!demo || design.weddingGallery === "true") && design.gallery !== "false";
  const showWelcome = !hidden.has("invitation") && Boolean(event?.wishMessage || design.brideParents || design.groomParents);
  const highlightVideo = !preview && showGallery && event?.visibility === "public" && event.highlightReelPath ? publicMediaUrl("gallery", event.highlightReelPath) : null;
  const share = path && design.whatsapp !== "false"
    ? `https://wa.me/?text=${encodeURIComponent(`${say("shareMessage", `You’re invited to ${event?.eventTitle || title}.`)} ${new URL(path, SITE_URL).href}`)}`
    : null;
  const schedule = hidden.has("timeline") ? [] : weddingSchedule(design).map((ceremony) => {
    const slot = ceremonyPhotoSlots.find((name) => name === ceremony.photo), photoUrl = slot && added(slot);
    return photoUrl ? { ...ceremony, photoUrl } : ceremony;
  });
  const mapQuery = (/^https?:/i.test(design.venueMap ?? "") ? "" : design.venueMap?.trim()) || event?.venueAddress?.trim() || event?.venueName?.trim();
  const mapLinks = resolveVenueMapLinks(event?.mapsUrl ?? null, event?.mapsEmbedUrl ?? null);
  const directions = mapLinks.mapsUrl && /^https?:\/\//i.test(mapLinks.mapsUrl)
    ? mapLinks.mapsUrl : mapQuery ? buildMapsSearchUrl(mapQuery) : null;
  const mapEmbed = mapLinks.mapsEmbedUrl && /^https:\/\/(?:www\.|maps\.)?google\.com\/maps(?:[/?]|$)/i.test(mapLinks.mapsEmbedUrl)
    ? mapLinks.mapsEmbedUrl : mapQuery ? buildMapsEmbedUrl(mapQuery) : null;
  const showVenue = event?.venueName || event?.venueAddress || directions;
  const showGuestDetails = !hidden.has("eventDetails")
    && Boolean(showVenue || event?.dressCode || design.gift || design.accommodation || design.travel || event?.additionalNotes);
  const showGuestTools = !demo && !hidden.has("shareWishes") && path && (event?.publicMemoriesEnabled || showGallery || design.display !== "false" || share);
  const navLinks = [
    ...(schedule.length ? [{ label: "Schedule", href: "#ceremonies" }] : []),
    ...(showGuestDetails ? [{ label: "Guest details", href: "#guest-details" }] : []),
    ...(publicRsvp ? [{ label: "RSVP", href: "#rsvp" }] : []),
    ...(showGuestTools ? [{ label: "Memories", href: "#share-celebration" }] : []),
  ];

  // RSVP, guest tools, story, film and gallery: after the guest details in every layout
  const extras = (
    <>
      {venuePhoto && !hidden.has("eventDetails") && <WeddingMedia id="venue-photo" src={venuePhoto} alt={event?.venueName ? `${event.venueName}, the wedding venue` : "The wedding venue"} />}
      {event && publicRsvp && <WeddingRsvp event={event} title={say("rsvpTitle")} />}
      {path && event && showGuestTools && (
        <section className={styles.guestTools} id="share-celebration">
          <h2 data-edit="memoriesTitle">{say("memoriesTitle")}</h2>
          <div className={styles.links}>
            {event.publicMemoriesEnabled && <Link data-edit="uploadLabel" href={`${path}/memories`}><Camera size={18} /> {say("uploadLabel")}</Link>}
            {showGallery && <Link data-edit="galleryLabel" href={`${path}/gallery`}>{say("galleryLabel")}</Link>}
            {design.display !== "false" && <Link data-edit="displayLabel" href={`${path}/display`}><Monitor size={18} /> {say("displayLabel")}</Link>}
            {share && <a data-edit="wShare shareMessage" href={share} target="_blank" rel="noreferrer"><Share2 size={18} /> {say("wShare")}</a>}
          </div>
        </section>
      )}
      {design.coupleStory && <section id="story" className={styles.welcome}>
        <h2 data-edit="storyTitle">{design.storyTitle || "Our story"}</h2><p data-edit="coupleStory" className={styles.prose}>{design.coupleStory}</p>
      </section>}
      {highlightVideo && <section className={styles.welcome} id="wedding-video">
        <h2>{design.videoTitle || "Wedding film"}</h2>
        <video className={layouts.memoryFilm} src={highlightVideo} controls playsInline preload="none" />
      </section>}
      {event && showGallery && !preview && (
        <>
          {!hidden.has("gallery") && <GallerySectionServer eventId={event.id} eventSlug={event.slug} photos={galleryPhotos} chapterTitles={event.galleryChapterTitles} />}
          {!hidden.has("memoryWall") && <MemoryWallSection eventId={event.id} eventSlug={event.slug} publicMemoriesEnabled={event.publicMemoriesEnabled} category={event.category} />}
        </>
      )}
      {closingVideo && <WeddingMedia id="closing-video" video wide={wideClosing} src={closingVideo} alt={title} />}
      {closingPhoto && <WeddingMedia id="closing-photo" wide={wideClosing} src={closingPhoto} alt={title} />}
    </>
  );
  const venueAddress = event?.venueAddress?.trim();
  const guestCards: PalaceGuestCard[] = !(palace || phulkariV2 || ownDesign) || !showGuestDetails ? [] : [
    ...(showVenue ? [{
      key: "venue" as const, title: design.venueTitle || "Venue & directions",
      lines: [event?.venueName, venueAddress && !venueAddress.startsWith(event?.venueName?.trim() || "\0") ? venueAddress : null],
      link: directions ? { href: directions, label: design.directionsLabel || "Open Google Map" } : null,
    }] : []),
    ...(event?.dressCode ? [{ key: "dress" as const, title: design.dressCodeTitle || "Dress code", lines: [event.dressCode] }] : []),
    ...(design.gift ? [{ key: "gift" as const, title: design.giftTitle || "Gift preferences", lines: [design.gift] }] : []),
    ...(design.accommodation ? [{ key: "accommodation" as const, title: design.accommodationTitle || "Accommodation", lines: [design.accommodation] }] : []),
    ...(design.travel ? [{ key: "travel" as const, title: design.travelTitle || "Travel information", lines: [design.travel] }] : []),
    ...(event?.additionalNotes ? [{ key: "notes" as const, title: design.notesTitle || "Good to know", lines: [event.additionalNotes] }] : []),
  ];

  // Regional designs (Gujarati Bandhani, …): their own standalone invite, full screen, instead of the sections below
  const regional = regionalInviteTheme(selectedTheme);
  if (regional && event) {
    const whatsapp = preview ? null : (await getEventWhatsAppContact(event.id))?.number;
    const storyPhotos = preview || !showGallery ? [] : galleryPhotos.slice(0, 6).map((photo) => ({ src: photo.url, caption: photo.caption ?? "" }));
    const ownStory = storyPhotoSlots.map((slot) => added(slot));
    return (
      <>
        {!preview && event.pageStatus === "published" && <PageViewBeacon eventId={event.id} page="landing" />}
        <RegionalInviteFrame title={`Wedding invitation: ${title}`} hide={[
          // Event Settings → sections, same switches as the other designs
          ...(!showCountdown ? ["date" as const] : []),
          ...(hidden.has("timeline") ? ["fest" as const, "reception" as const] : []),
          // A couple's own invite shows Our Story only with their photos (never the demo couple)
          ...(hidden.has("gallery") || design.gallery === "false" || (!demo && !storyPhotos.length && !ownStory.some(Boolean)) ? ["story" as const] : []),
          ...(hidden.has("eventDetails") ? ["reach" as const] : []),
          // RSVP stays hidden: the project's RSVP isn't wired to this invite's form
          "rsvp" as const,
        ]} hashtag={design.hashtag?.trim() || undefined} demoPhotos={demo} say={say} editor={editor} autoScroll={design.afterOpening !== "off"} story={ownStory}
          art={{ frame: added("frameArt"), envelope: added("envelopeArt"), curtain: added("curtainArt") }} data={{
          theme: regional, startAt: event.startAt, timezone: event.timezone,
          bride: design.bride, groom: design.groom, honoreeName: event.honoreeName,
          brideParents: design.brideParents, groomParents: design.groomParents, families: event.hostedBy,
          venueName: event.venueName, venueAddress: event.venueAddress, mapsUrl: directions,
          schedule, whatsapp, couplePhoto: customArtwork, venuePhoto, blessing, music: design.invitationAudio !== "off",
          story: storyPhotos,
          words: { sonOf: say("wSonOf"), daughterOf: say("wDaughterOf"), muhurat: say("wMuhurat"), blessing: say("wBlessing"), families: say("wFamilies"), seal: say("wSeal") },
        }} />
      </>
    );
  }

  return (
    <TemplateThemeWrapper theme={weddingPlatformTheme(selectedTheme)} overrides={event?.themeOverrides}>
      <SiteShell honoreeName={title} navLinks={navLinks} homeHref={path ?? "/"} footerVariant="minimal" hideFooter={demo} hideChatWidget={demo} hideNavbar={hideHeader}>
        <div className={`${styles.site} ${ownDesign ? "" : layout} ${layouts.custom} ${palace ? palaceStyles.page : ""}`}
          data-composition={composition ?? undefined} data-palette={ownDesign ? undefined : design.weddingPalette} data-typography={ownDesign ? undefined : design.weddingTypography} data-decoration={ownDesign ? undefined : design.weddingDecoration} style={ownArt}>
          {opening !== "none" && !ownDesign && <OpeningIntro words={{ line: say("wOpenLine"), button: say("wOpenButton", ""), hint: say("wOpenHint", ""), skip: say("wSkip") }} ownVideo={openingVideo || openingVideoWide ? { phone: openingVideo ?? openingVideoWide!, wide: openingVideoWide ?? openingVideo! } : undefined} mode={opening} title={title} seal={seal} card={{ first: design.bride?.trim() || title, second: design.bride?.trim() && design.groom?.trim() ? design.groom.trim() : "", line: heroIntro, date: date ?? undefined }} autoPreview={autoPreviewOpening} autoOpen={design.openingStart === "auto"} scrollAfter={design.afterOpening !== "off"} musicUrl={autoPreviewOpening || design.invitationAudio === "off" ? null : added("ownMusic") || design.invitationAudio || "/punjabi-wedding/wedding-music.mp3"} />}
          {!preview && event && event.pageStatus === "published" && <PageViewBeacon eventId={event.id} page="landing" />}
          {maharashtrianV6 ? (
            <MaharashtrianV6 title={title} blessing={blessing} coverDate={coverDate} bride={design.bride} groom={design.groom} intro={heroIntro} startAt={event?.datePollOpen ? undefined : event?.startAt} timezone={event?.timezone}
              venueName={event?.venueName} say={say} hashtag={design.hashtag?.trim() || undefined} showIntro={opening !== "none"}
              countdown={event && showCountdown ? { date: event.startAt, title: design.countdownTitle || "Counting down to the wedding" } : null}
              welcome={showWelcome ? {
                kicker: design.welcomeKicker || "With the blessings of our families",
                title: design.welcomeTitle || "Welcome to our wedding", message: event?.wishMessage,
                brideParents: design.brideParents, groomParents: design.groomParents,
              } : null}
              schedule={schedule} scheduleTitle={design.scheduleTitle || "Wedding Ceremonies"}
              explore={schedule.length || guestCards.length ? {
                href: schedule.length ? "#ceremonies" : "#guest-details", label: design.exploreLabel || "Explore our wedding celebrations",
              } : null}
              guestTitle={design.guestDetailsTitle || "Good to know"} guestCards={guestCards} closing={design.closing}>
              {extras}
            </MaharashtrianV6>
          ) : christianV4 ? (
            <ChristianV4 title={title} blessing={blessing} coverDate={coverDate} bride={design.bride} groom={design.groom} intro={heroIntro} startAt={event?.datePollOpen ? undefined : event?.startAt} timezone={event?.timezone}
              venueName={event?.venueName} say={say} hashtag={design.hashtag?.trim() || undefined} showIntro={opening !== "none"}
              countdown={event && showCountdown ? { date: event.startAt, title: design.countdownTitle || "Counting down to the wedding" } : null}
              welcome={showWelcome ? {
                kicker: design.welcomeKicker || "With the blessings of our families",
                title: design.welcomeTitle || "Welcome to our wedding", message: event?.wishMessage,
                brideParents: design.brideParents, groomParents: design.groomParents,
              } : null}
              schedule={schedule} scheduleTitle={design.scheduleTitle || "Wedding Ceremonies"}
              explore={schedule.length || guestCards.length ? {
                href: schedule.length ? "#ceremonies" : "#guest-details", label: design.exploreLabel || "Explore our wedding celebrations",
              } : null}
              guestTitle={design.guestDetailsTitle || "Good to know"} guestCards={guestCards} closing={design.closing}>
              {extras}
            </ChristianV4>
          ) : rajasthaniV6 ? (
            <RajasthaniV6 title={title} blessing={blessing} bride={design.bride} groom={design.groom} intro={heroIntro} date={date} startAt={event?.startAt}
              venueName={event?.venueName} say={say} hashtag={design.hashtag?.trim() || undefined} showIntro={opening !== "none"}
              countdown={event && showCountdown ? { date: event.startAt, title: design.countdownTitle || "Counting down to the wedding" } : null}
              welcome={showWelcome ? {
                kicker: design.welcomeKicker || "With the blessings of our families",
                title: design.welcomeTitle || "Welcome to our wedding", message: event?.wishMessage,
                brideParents: design.brideParents, groomParents: design.groomParents,
              } : null}
              schedule={schedule} scheduleTitle={design.scheduleTitle || "Wedding Ceremonies"}
              explore={schedule.length || guestCards.length ? {
                href: schedule.length ? "#ceremonies" : "#guest-details", label: design.exploreLabel || "Explore Our Wedding Celebrations",
              } : null}
              guestTitle={design.guestDetailsTitle || "Good to know"} guestCards={guestCards} closing={design.closing}>
              {extras}
            </RajasthaniV6>
          ) : phulkariV2 ? (
            <PhulkariV2 say={say} labels={countdownWords} blessing={blessing} hashtag={design.hashtag?.trim() || undefined} title={title} bride={design.bride} groom={design.groom} intro={heroIntro} date={date} startAt={event?.startAt}
              artwork={showCaricature ? caricature : "/punjabi-wedding/phulkari-couple.webp"} customArtwork={customArtwork}
              countdown={event && showCountdown ? { date: event.startAt, title: design.countdownTitle || "Counting down to the wedding" } : null}
              schedule={schedule} scheduleTitle={design.scheduleTitle || "Wedding Ceremonies"}
              welcome={showWelcome ? {
                kicker: design.welcomeKicker || "With the blessings of our families",
                title: design.welcomeTitle || "Welcome to our wedding", message: event?.wishMessage,
                brideParents: design.brideParents, groomParents: design.groomParents,
              } : null}
              explore={schedule.length || guestCards.length ? {
                href: schedule.length ? "#ceremonies" : "#guest-details", label: design.exploreLabel || "Explore Our Wedding Celebrations",
              } : null}
              rsvp={Boolean(publicRsvp)} guestTitle={design.guestDetailsTitle || "For our guests"} guestCards={guestCards}
              map={showGuestDetails && mapEmbed ? { src: mapEmbed, title: `Google Map for ${event?.venueName || "the wedding venue"}` } : null}
              closing={design.closing}>
              {extras}
            </PhulkariV2>
          ) : palace ? (
            <PalaceV2 say={say} labels={countdownWords} blessing={blessing} hashtag={design.hashtag?.trim() || undefined} title={title} bride={design.bride} groom={design.groom} intro={heroIntro} date={date} startAt={event?.startAt}
              venue={event?.venueName} artwork={palace3d ? "/punjabi-wedding/palace-3d/scene.webp" : showCaricature ? caricature : "/punjabi-wedding/royal-decor.webp"} customArtwork={customArtwork}
              countdown={event && showCountdown ? { date: event.startAt, title: design.countdownTitle || "Counting down to the wedding" } : null}
              schedule={schedule} scheduleTitle={design.scheduleTitle || "Wedding Ceremonies"}
              welcome={showWelcome ? {
                title: design.welcomeTitle || "Welcome to our wedding", message: event?.wishMessage,
                brideParents: design.brideParents, groomParents: design.groomParents,
              } : null}
              explore={guestCards.length || schedule.length ? {
                href: guestCards.length ? "#guest-details" : "#ceremonies", label: design.exploreLabel || "Explore Our Wedding",
              } : null}
              rsvp={Boolean(publicRsvp)} guestTitle={design.guestDetailsTitle || "For our guests"} guestCards={guestCards}
              closing={design.closing}>
              {extras}
            </PalaceV2>
          ) : (<PalaceReveal contents>
          <WeddingHero blessing={blessing} themed={Boolean(selectedTheme)} artwork={showCaricature ? caricature : undefined}
            customArtwork={customArtwork} title={title} intro={heroIntro} date={date} startAt={event?.startAt}
            hashtag={design.hashtag} motion={royalMotion} animated={animated} petals={selectedTheme === "phulkari" ? "phulkari" : "rose"} venue={event?.venueName?.trim() || undefined} venueAddress={venueAddress || undefined} schedule={schedule.length > 0} rsvp={Boolean(publicRsvp)} exploreLabel={design.exploreLabel} copyHint={say("wCopy")} />
          {countdownArtwork}
          {showWelcome && (
            <section id="welcome" className={styles.welcome} data-edit={["royal", "editorial", "cinematic"].includes(selectedTheme ?? "royal") ? "sceneArt" : undefined} data-edit-at="corner">
              {animated && <SectionPetals />}
              <p data-reveal={animated ? "" : undefined} data-reveal-style="zoom" data-edit="welcomeKicker" className={styles.kicker}>{design.welcomeKicker || "With the blessings of our families"}</p>
              <h2 data-edit="welcomeTitle" data-reveal={animated || undefined} data-reveal-style="title">{design.welcomeTitle || "Welcome to our wedding"}</h2>
              {event?.wishMessage && <p data-edit="wishMessage" data-reveal={animated || undefined} className={styles.prose}>{event.wishMessage}</p>}
              <div data-reveal={animated || undefined} className={styles.families}>
                {design.brideParents && <div><h3 data-edit="@names">{design.bride || "Bride"}</h3><p data-edit="brideParents wDaughterOf">{say("wDaughterOf")} {design.brideParents}</p></div>}
                {design.groomParents && <div><h3 data-edit="@names">{design.groom || "Groom"}</h3><p data-edit="groomParents wSonOf">{say("wSonOf")} {design.groomParents}</p></div>}
              </div>
            </section>
          )}
          <WeddingEventTimeline dressLabel={say("wDress")} mapLabel={say("wCeremonyMap")} schedule={schedule} title={design.scheduleTitle || "Wedding Ceremonies"} themed={Boolean(selectedTheme)} motion={royalMotion} animated={animated} />
          {showGuestDetails && (
            <section className={styles.details} id="guest-details">
              {animated && <SectionPetals />}
              <h2 data-edit="guestDetailsTitle" data-reveal={animated || undefined} data-reveal-style="title">{design.guestDetailsTitle || "For our guests"}</h2>
              <div className={styles.detailGrid}>
                {showVenue && <div data-reveal={animated || undefined} data-reveal-style="unveil" className={royalMotion ? palaceStyles.royalCard : undefined} style={royalMotion ? { transitionDelay: "0ms" } : undefined}><h3 data-edit="venueTitle">{design.venueTitle || "Venue & directions"}</h3><p data-edit="venueName">{event?.venueName}</p>
                  <p data-edit="venueAddress" className={styles.prose}>{event?.venueAddress}</p>
                  {directions && <a data-edit="directionsLabel venueMap" href={directions} target="_blank" rel="noreferrer">{design.directionsLabel || "Open Google Maps"}</a>}
                </div>}
                {event?.dressCode && <div data-reveal={animated || undefined} data-reveal-style="unveil" className={royalMotion ? palaceStyles.royalCard : undefined} style={royalMotion ? { transitionDelay: "140ms" } : undefined}><h3 data-edit="dressCodeTitle">{design.dressCodeTitle || "Dress code"}</h3><p data-edit="dressCode" className={styles.prose}>{event.dressCode}</p></div>}
                {design.gift && <div data-reveal={animated || undefined} data-reveal-style="unveil" className={royalMotion ? palaceStyles.royalCard : undefined} style={royalMotion ? { transitionDelay: "280ms" } : undefined}><h3 data-edit="giftTitle">{design.giftTitle || "Gift preferences"}</h3><p data-edit="gift" className={styles.prose}>{design.gift}</p></div>}
                {design.accommodation && <div data-reveal={animated || undefined} data-reveal-style="unveil" className={royalMotion ? palaceStyles.royalCard : undefined} style={royalMotion ? { transitionDelay: "0ms" } : undefined}><h3 data-edit="accommodationTitle">{design.accommodationTitle || "Accommodation"}</h3><p data-edit="accommodation" className={styles.prose}>{design.accommodation}</p></div>}
                {design.travel && <div data-reveal={animated || undefined} data-reveal-style="unveil" className={royalMotion ? palaceStyles.royalCard : undefined} style={royalMotion ? { transitionDelay: "140ms" } : undefined}><h3 data-edit="travelTitle">{design.travelTitle || "Travel information"}</h3><p data-edit="travel" className={styles.prose}>{design.travel}</p></div>}
                {event?.additionalNotes && <div data-reveal={animated || undefined} data-reveal-style="unveil" className={royalMotion ? palaceStyles.royalCard : undefined} style={royalMotion ? { transitionDelay: "280ms" } : undefined}><h3 data-edit="notesTitle">{design.notesTitle || "Good to know"}</h3><p data-edit="additionalNotes" className={styles.prose}>{event.additionalNotes}</p></div>}
              </div>
              {mapEmbed && (
                <iframe data-edit="venueMap venueAddress" className={styles.venueMap} src={mapEmbed} title={`Google Map for ${event?.venueName || "the wedding venue"}`}
                  loading="lazy" referrerPolicy={preview ? "no-referrer" : "no-referrer-when-downgrade"} allowFullScreen />
              )}
            </section>
          )}
          {extras}
          {(design.closing || design.hashtag?.trim()) && <section id="closing" className={styles.closing} data-edit={selectedTheme === "cinematic" ? "sceneArt" : undefined} data-edit-at="corner">
            {animated && <SectionPetals />}
            {design.closing && <p data-edit="closing" data-reveal={animated || undefined} className={styles.prose}>{design.closing}</p>}
            <h2 data-edit="@names" data-reveal={animated || undefined} data-reveal-style="title">{title}</h2>
            {design.hashtag?.trim() && <div data-reveal={animated || undefined} className={palaceStyles.closingTag}>
              <p data-edit="wTagLine">{say("wTagLine")}</p>
              <CopyHashtag hashtag={design.hashtag.trim()} hint={say("wCopy")} />
            </div>}
          </section>}
          </PalaceReveal>)}
        </div>
      </SiteShell>
    </TemplateThemeWrapper>
  );
}
