import type { Metadata } from "next";
import Link from "next/link";

import { SiteShell } from "@/components/layout/site-shell";
import { SectionHeading } from "@/components/ui/section-heading";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { ABOUT_LINKS, ABOUT_SECTIONS } from "@/features/seo/site-pages";
import { BUILDER, SITE_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: `About ${SITE_NAME}: Digital Invitations Made for Indian Events`,
  description: `${SITE_NAME} makes digital invitations and event websites with RSVP, maps and photo sharing for Indian weddings and celebrations. Built and run by ${BUILDER.name}.`,
};

export default function AboutPage() {
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <SectionHeading
            as="h1"
            title={`About ${SITE_NAME}`}
            description={`${SITE_NAME} makes digital invitations and event websites for weddings, birthdays and other celebrations. It is built and operated by ${BUILDER.name}.`}
          />
          <div className="mt-12 space-y-10">
            {ABOUT_SECTIONS.map((section) => (
              <section key={section.heading}>
                <h2 className="font-display text-2xl text-navy-950">{section.heading}</h2>
                <p className="mt-3 leading-relaxed text-navy-700">{section.body}</p>
              </section>
            ))}
            <section>
              <h2 className="font-display text-2xl text-navy-950">Where to go next</h2>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {ABOUT_LINKS.map((link) => (
                  <li key={link.href} className="rounded-2xl border border-navy-950/10 bg-white p-5">
                    <Link href={link.href} className="font-display text-lg text-navy-950 underline-offset-4 hover:underline">{link.label}</Link>
                    <p className="mt-1 text-sm leading-relaxed text-navy-700">{link.text}</p>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className="font-display text-2xl text-navy-950">Talk to us</h2>
              <p className="mt-3 leading-relaxed text-navy-700">
                Use the <Link href="/contact" className="underline underline-offset-2">contact form</Link>, or{" "}
                <a href={BUILDER.whatsappUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">message {BUILDER.name} on WhatsApp</a>.
                Common questions are answered in the <Link href="/faq" className="underline underline-offset-2">FAQ</Link>.
              </p>
            </section>
          </div>
        </div>
      </div>
    </SiteShell>
  );
}
