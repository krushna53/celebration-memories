import { MailCheck } from "lucide-react";

import { SectionHeading } from "@/components/ui/section-heading";
import { Reveal } from "@/components/motion/reveal";
import { QuickRsvp } from "@/features/rsvp/quick-rsvp";
import { NameOnlyRsvp } from "@/features/rsvp/name-only-rsvp";
import { RsvpWord } from "@/features/rsvp/rsvp-words";
import { RsvpResponsesList } from "@/features/rsvp/rsvp-responses-list";
import { getRsvpConfig } from "@/services/rsvp-config";
import { getEventSegment } from "@/lib/event-segment";
import type { EventCategory } from "@/types/event";

interface RsvpTeaserSectionProps {
  eventId?: string;
  eventSlug?: string;
  publicRsvpEnabled?: boolean;
  honoreeName?: string;
  /** Picks professional default RSVP wording for corporate-type events. */
  category?: EventCategory | null;
  /** The wedding website maker's preview: worded as on a published website, without the form. */
  sample?: boolean;
}

/**
 * The homepage RSVP anchor section. Normally guests RSVP through their
 * own personal invitation link, so this just points them there. When an
 * event has opted into a shared RSVP link (events.public_rsvp_enabled —
 * see Event Settings), the actual self-service form is embedded right
 * here — no extra click to a separate page — for visitors who arrived
 * through a shared/direct link rather than a personal invitation. That
 * form is the 3-click QuickRsvp (Yes → Confirm with Google → done), with
 * the original phone-based form one tap away for guests without Google.
 */
export async function RsvpTeaserSection({
  eventId,
  eventSlug,
  publicRsvpEnabled,
  honoreeName = "",
  category,
  sample = false,
}: RsvpTeaserSectionProps) {
  const showPublicForm = Boolean(publicRsvpEnabled && eventSlug && eventId);
  const rsvpConfig = showPublicForm && eventId ? await getRsvpConfig(eventId) : undefined;
  const nameOnly = Boolean(rsvpConfig?.nameOnly);
  const eyebrow = <RsvpWord name="eyebrow">Kindly Respond</RsvpWord>;

  return (
    <section id="rsvp" className="bg-ivory-50 py-20 sm:py-28">
      <div className="mx-auto max-w-xl px-6 text-center">
        <Reveal>
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-gold-500/10 text-gold-600">
            <MailCheck size={26} />
          </div>
          {showPublicForm || sample ? (
            <>
              <SectionHeading eyebrow={eyebrow} title={<RsvpWord name="title">Will you be joining us?</RsvpWord>} />
              <p className="mx-auto mt-6 max-w-md text-sm leading-relaxed text-navy-700/80 sm:text-base">
                <RsvpWord name="intro">
                  {nameOnly ? (
                    <>Just add your name and let us know if you can make it.</>
                  ) : (
                    <>
                      One quick reply — say yes and confirm with Google. Got a
                      personal invitation link? Use that one instead.
                    </>
                  )}
                </RsvpWord>
              </p>
            </>
          ) : (
            <>
              <SectionHeading
                eyebrow={eyebrow}
                title={<RsvpWord name="title">Your Personal Invitation Is On Its Way</RsvpWord>}
              />
              <p className="mx-auto mt-6 max-w-md text-sm leading-relaxed text-navy-700/80 sm:text-base">
                <RsvpWord name="intro">
                  Each guest receives a personal invitation link by WhatsApp or
                  email — simply open it to RSVP, no account needed. If
                  you&rsquo;ve received your link, use it to confirm; if not, it
                  will arrive shortly.
                </RsvpWord>
              </p>
            </>
          )}
        </Reveal>
      </div>

      {showPublicForm ? (
        <div className="mx-auto mt-10 max-w-xl px-6">
          <Reveal delay={0.1}>
            {rsvpConfig?.nameOnly ? (
              <NameOnlyRsvp eventSlug={eventSlug!} eventId={eventId!} config={rsvpConfig} segment={getEventSegment(category)} />
            ) : (
              <QuickRsvp eventSlug={eventSlug!} eventId={eventId!} honoreeName={honoreeName} rsvpConfig={rsvpConfig} segment={getEventSegment(category)} />
            )}
          </Reveal>
          {rsvpConfig?.showResponses ? <RsvpResponsesList eventId={eventId!} config={rsvpConfig} /> : null}
        </div>
      ) : null}
    </section>
  );
}
