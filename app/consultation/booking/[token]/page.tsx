import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarPlus, MessageCircle, Video } from "lucide-react";

import { SiteShell } from "@/components/layout/site-shell";
import { Button } from "@/components/ui/button";
import { ResumePayment } from "@/features/consultation/resume-payment";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { SITE_NAME } from "@/lib/constants";
import { calendarUrl, callTimeLabel, CONSULTATION_PLANS } from "@/lib/consultations";
import { checkConsultation, consultationWhatsAppUrl, type ConsultationStatus } from "@/services/consultations";

export const dynamic = "force-dynamic";
// The address is the customer's key to their booking, so it isn't passed on to other sites either.
export const metadata: Metadata = { title: `Your call | ${SITE_NAME}`, robots: { index: false, follow: false }, referrer: "no-referrer" };

const HEADINGS: Record<ConsultationStatus, { title: string; text: string }> = {
  paid: { title: "Your call is booked", text: "We’ve emailed you these details too." },
  pending: { title: "Finish your booking", text: "We’re holding this time for you for a few minutes. If you’ve just paid, refresh this page in a moment." },
  review: { title: "Payment received, let’s pick a new time", text: "Your payment came through after we had to release this time. We’ll contact you to agree a new one, or refund you if none suits." },
  expired: { title: "This booking wasn’t paid for", text: "The time has been released and you haven’t been charged. You can book again whenever you like." },
  completed: { title: "Thanks for talking with us", text: "We hope the call helped. Message us if anything is still unclear." },
  cancelled: { title: "This call was cancelled", text: "Message us if you’d like to arrange another." },
};

export default async function BookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const booking = await checkConsultation(token);
  if (!booking) notFound();

  const plan = CONSULTATION_PLANS[booking.plan];
  const heading = HEADINGS[booking.status];
  const booked = booking.status === "paid";
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} footerVariant="minimal">
      <div className="min-h-[70vh] bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-xl px-4 sm:px-6">
          <h1 className="font-display text-3xl text-navy-950 sm:text-4xl">{heading.title}</h1>
          <p className="mt-3 text-navy-700">{heading.text}</p>
          <dl className="mt-8 grid gap-4 rounded-2xl border border-navy-950/10 bg-white p-6 text-navy-950">
            <div><dt className="text-sm text-navy-700">Call</dt><dd>{plan.name}, {plan.minutes} minutes</dd></div>
            <div><dt className="text-sm text-navy-700">When</dt><dd>{callTimeLabel(booking.starts_at)}</dd></div>
            <div><dt className="text-sm text-navy-700">{booked || booking.status === "review" ? "Paid" : "Price"}</dt><dd>₹{(booking.amount_paise / 100).toLocaleString("en-IN")}</dd></div>
            {booked && !booking.meet_link ? <div><dt className="text-sm text-navy-700">Google Meet</dt><dd>We&rsquo;ll email your link before the call.</dd></div> : null}
          </dl>
          <div className="mt-6 flex flex-wrap gap-3">
            {booked && booking.meet_link ? (
              <Button asChild size="lg"><a href={booking.meet_link} target="_blank" rel="noopener noreferrer"><Video size={18} aria-hidden="true" />Join on Google Meet</a></Button>
            ) : null}
            {booked ? (
              <Button asChild size="lg" variant="outline">
                <a href={calendarUrl({ plan: booking.plan, startsAt: booking.starts_at, endsAt: booking.ends_at, meetLink: booking.meet_link })} target="_blank" rel="noopener noreferrer"><CalendarPlus size={18} aria-hidden="true" />Add to calendar</a>
              </Button>
            ) : null}
            {booking.status === "pending" ? <ResumePayment token={token} price={`₹${(booking.amount_paise / 100).toLocaleString("en-IN")}`} /> : null}
            {booking.status === "expired" ? <Button asChild size="lg"><Link href={`/consultation?plan=${booking.plan}`}>Choose a new time</Link></Button> : null}
          </div>
          <p className="mt-8 text-sm text-navy-700">
            <a href={consultationWhatsAppUrl(booking)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 underline underline-offset-2">
              <MessageCircle size={16} aria-hidden="true" />Need another time? Message us on WhatsApp
            </a>
          </p>
        </div>
      </div>
    </SiteShell>
  );
}
