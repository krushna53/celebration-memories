import type { Metadata } from "next";

import { SiteShell } from "@/components/layout/site-shell";
import { BookingForm } from "@/features/consultation/booking-form";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { BUILDER, SITE_NAME } from "@/lib/constants";
import { consultationPrice, isConsultationPlan, type ConsultationPlanId, type SlotDay } from "@/lib/consultations";
import { availableSlots } from "@/services/consultations";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `Book a Call: Get Help With Your Event Page | ${SITE_NAME}`,
  description: `Talk to us on Google Meet from ${consultationPrice("starter")}. See how ${SITE_NAME} works, get help choosing a plan, or build your event page together.`,
};

async function loadSlots(): Promise<Record<ConsultationPlanId, SlotDay[]> | null> {
  try {
    // One after the other, so expired holds are only cleaned up once.
    const starter = await availableSlots("starter");
    const [together, business] = await Promise.all([availableSlots("together"), availableSlots("business")]);
    return { starter, together, business };
  } catch (err) {
    console.error("[consultations] couldn't load times", err instanceof Error ? err.message : err);
    return null;
  }
}

export default async function ConsultationPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const [{ plan }, slots] = await Promise.all([searchParams, loadSlots()]);
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h1 className="font-display text-3xl text-navy-950 sm:text-5xl">Talk it through with us</h1>
            <p className="mt-5 text-lg leading-relaxed text-navy-700">
              Book a one-to-one call on Google Meet. We&rsquo;ll show you how to make your event page yourself and what
              each plan gives you.
            </p>
          </div>
          <div className="mt-12">
            {slots ? (
              <BookingForm slots={slots} initialPlan={isConsultationPlan(plan) ? plan : "starter"} />
            ) : (
              <p className="rounded-xl border border-navy-950/10 bg-white p-5 text-navy-700">
                Booking isn&rsquo;t available right now.{" "}
                <a href={BUILDER.whatsappUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Message us on WhatsApp</a>{" "}
                and we&rsquo;ll arrange a call.
              </p>
            )}
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
