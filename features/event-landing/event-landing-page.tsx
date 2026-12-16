import { listGalleryPhotos } from "@/services/gallery-photos";
import { listMilestones } from "@/services/timeline";
import { canSeePrivatePhotos } from "@/services/event-access";
import { toEventDisplayData } from "@/lib/event-display";
import { resolveTemplate } from "@/lib/templates";
import { CustomCssBlock } from "@/features/event-landing/custom-css-block";
import { AvatarWidgetLoader } from "@/features/event-avatar/avatar-widget-loader";
import { EventPageChrome, PlatformChromeProvider } from "@/components/layout/platform-chrome";
import type { EventRecord } from "@/types/event";
import type { GalleryPhotoRecord, TimelineMilestoneRecord } from "@/types/content";

interface EventLandingPageProps {
  event: EventRecord | null;
  /** Render with this template instead of the event's own — the template picker's preview popup. */
  templateOverride?: string;
}

/**
 * The full public "mini-site" for one event: Hero through Memory Wall,
 * rendered through whichever template the event has selected (see
 * /lib/templates.ts — falls back to the default "Royal Gold" look when
 * there's no event row, matching the platform's original design).
 *
 * Shared by the primary homepage (/, always EVENT_SLUG) and the generic
 * /events/[slug] route, so every event gets the identical experience
 * regardless of which URL it's reached through.
 */
export async function EventLandingPage({ event, templateOverride }: EventLandingPageProps) {
  let galleryPhotos: GalleryPhotoRecord[] = [];
  let milestones: TimelineMilestoneRecord[] = [];

  if (event) {
    try {
      // Private event + anonymous visitor → public gallery photos and timeline covers only.
      const full = await canSeePrivatePhotos(event.id);
      [galleryPhotos, milestones] = await Promise.all([
        listGalleryPhotos(event.id, { publicOnly: !full }),
        listMilestones(event.id, { coversOnly: !full }),
      ]);
    } catch (err) {
      console.error("EventLandingPage failed to load gallery/timeline:", err);
    }
  }

  const template = await resolveTemplate(templateOverride ?? event?.templateSlug);
  const TemplateComponent = template.component;
  const displayData = toEventDisplayData(event);

  return (
    <>
      <CustomCssBlock css={event?.customCss ?? null} />
      {/* No site header or footer on an event page, its previews included. */}
      <EventPageChrome>
        <PlatformChromeProvider hidden={event?.hidePlatformBranding ?? false}>
          <TemplateComponent
            event={event}
            displayData={displayData}
            galleryPhotos={galleryPhotos}
            milestones={milestones}
          />
        </PlatformChromeProvider>
      </EventPageChrome>
      {event && event.aiAvatarEnabled ? (
        <AvatarWidgetLoader eventId={event.id} honoreeName={event.honoreeName} />
      ) : null}
    </>
  );
}
