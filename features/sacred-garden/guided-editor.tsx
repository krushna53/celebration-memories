import Link from "next/link";
import CreateInvitation from "@/app/weddings/websites/create/CreateInvitation";
import { SiteShell } from "@/components/layout/site-shell";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { RsvpTeaserSection } from "@/features/rsvp/rsvp-teaser-section";
import { gardenForm } from "@/features/sacred-garden/guided-store";
import UnderNav from "@/features/sacred-garden/under-nav";
import { EditCountdown } from "@/features/weddings/edit-countdown";
import type { EventRecord } from "@/types/event";

/** A couple's own saved website (/account/weddings/<id>/edit) in the website maker. */
export function GuidedGardenEditor({ event, own, editableUntil }: {
  event: EventRecord;
  own: { weddingId: string; live: boolean; paid: boolean; accountHref: string };
  editableUntil: string | null;
}) {
  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} showLogin hideChatWidget>
      <UnderNav>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-[#fffaf3] px-5 py-3 text-sm text-stone-800">
          <Link href={own.accountHref} className="underline">Back to your website</Link>
          {own.live && editableUntil && <EditCountdown until={editableUntil} timezone={event.timezone} />}
        </div>
        <CreateInvitation own={own} initialForm={gardenForm(event, own.live)}
          rsvp={<RsvpTeaserSection eventId={event.id} eventSlug={event.slug} publicRsvpEnabled={event.publicRsvpEnabled}
            honoreeName={event.honoreeName} category={event.category} />} />
      </UnderNav>
    </SiteShell>
  );
}
