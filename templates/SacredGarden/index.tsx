import type { BirthdayTemplateProps } from "@/lib/templates";
import { SiteShell } from "@/components/layout/site-shell";
import { EventSections } from "@/features/event-landing/event-sections";
import { formDefaults, SAMPLE_SITES } from "@/features/sacred-garden/lib/invitation-form";
import { resolveDesignMedia } from "@/features/sacred-garden/lib/design";
import { otherDesign } from "@/features/sacred-garden/lib/website-designs";
import WebsiteDesign from "@/features/sacred-garden/WebsiteDesign";
import SacredGardenEvent from "./SacredGardenEvent";
import { EditDesignButton } from "./edit-design-button";
import { TemplateThemeWrapper } from "@/templates/shared/template-theme-wrapper";
import { gardenSiteTheme } from "./theme";

/** Envelope films we already have, by the initials on their wax seal. */
const FILMS: Record<string, string> = { "K & A": SAMPLE_SITES["sample-photo"].envelopeFilm };

/** "2026-11-23T13:00:00Z" in the event's timezone → "2026-11-23T18:30" (the Sacred Garden form's date). */
function localDateTime(iso: string, timeZone: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * Sacred Garden (moved from krushna-53-invitations): its own full page, not the shared section stack.
 * The couple ("Kabir & Aditi"), date, venue and dress code come from the event; everything else from the design the
 * couple made on /weddings/websites/create (events.design_config), else the design's sample text.
 * A website made there in another design (its `showcase` field: Royal Elephant, Curtain Card) shows that page instead.
 */
export default function SacredGarden({ event, displayData, galleryPhotos, milestones }: BirthdayTemplateProps) {
  const rawName = event?.honoreeName ?? displayData.honoreeName;
  // a fresh draft is called "New Event" until the host names it; show the sample couple instead
  const coupleName = rawName.trim() === "New Event" ? "" : rawName;
  const [groom = "", bride = ""] = coupleName.split(/\s*(?:&|\band\b)\s*/i);
  // the couple's own design from the create page, if they made one there (the event's columns still win, so admin edits show)
  const design = event?.designConfig ? resolveDesignMedia(event.designConfig) : {};
  const form = {
    ...formDefaults,
    ...design,
    groom: groom.trim() || formDefaults.groom,
    bride: bride.trim() || formDefaults.bride,
    date: event ? localDateTime(event.startAt, event.timezone || "Asia/Kolkata") : formDefaults.date,
    venueName: displayData.venueName || formDefaults.venueName,
    venueAddress: displayData.venueAddress || formDefaults.venueAddress,
    venueMap: design.venueMap || [displayData.venueName, displayData.venueAddress].filter(Boolean).join(", ") || formDefaults.venueMap,
    dress: displayData.dressCode || formDefaults.dress,
  };
  const letters = `${form.groom[0]} & ${form.bride[0]}`.toUpperCase();
  const film = form.envelopeFilm && form.envelopeLetters === letters ? form.envelopeFilm : FILMS[letters];
  const other = otherDesign(form.showcase);
  // the site's own header and footer, like every template; sample events get the usual "Create your own" strip
  return (
    <SiteShell honoreeName={`${form.groom} & ${form.bride}`} transparentUntilScroll>
      {/* The garden design is the hero; the design already shows the countdown, invitation and details, so those are
          left out. The site's live RSVP (answers land in admin) and every section set after it in Event Settings →
          Homepage Sections (Share Wishes, Memory Wall…) take the design's own wax-seal RSVP spot, in the garden's
          colours; sections set before RSVP come after the garden. */}
      <EventSections
        event={event}
        displayData={displayData}
        galleryPhotos={galleryPhotos}
        milestones={milestones}
        omitSections={["countdown", "invitation", "eventDetails", "gallery"]}
        rsvpInHero
        renderHero={(_relive, { rsvpSlot }) => {
          const rsvp = <TemplateThemeWrapper theme={gardenSiteTheme({ ...form, ...other?.site })}>{rsvpSlot}</TemplateThemeWrapper>;
          return other
            ? <WebsiteDesign form={form} rsvp={rsvp} />
            : <SacredGardenEvent form={film ? { ...form, envelopeFilm: film, envelopeLetters: letters } : form} rsvp={rsvp} />;
        }}
      />
      {event ? <EditDesignButton eventId={event.id} /> : null}
    </SiteShell>
  );
}
