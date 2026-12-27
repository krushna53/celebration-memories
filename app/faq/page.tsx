import type { Metadata } from "next";
import Link from "next/link";

import { SiteShell } from "@/components/layout/site-shell";
import { SectionHeading } from "@/components/ui/section-heading";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { ALL_FAQS, FAQ_GROUPS } from "@/features/seo/site-pages";
import { SITE_NAME } from "@/lib/constants";
import { buildFaqJsonLd, JsonLd } from "@/lib/structured-data";

export const metadata: Metadata = {
  title: `Digital Invitation FAQ: RSVP, WhatsApp, Prices | ${SITE_NAME}`,
  description:
    "Do guests need an app? What does a digital wedding invitation cost? Can I change it later? Straight answers about invitations, RSVP, prices and privacy.",
};

export default function FaqPage() {
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin>
      <JsonLd data={buildFaqJsonLd(ALL_FAQS)} />
      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <SectionHeading as="h1" eyebrow="Help" title="Frequently asked questions" />
          {FAQ_GROUPS.map((group) => (
            <section key={group.id} id={group.id} className="mt-12 scroll-mt-28" aria-labelledby={`${group.id}-heading`}>
              <h2 id={`${group.id}-heading`} className="font-display text-2xl text-navy-950">{group.heading}</h2>
              <div className="mt-4 divide-y divide-navy-950/10 border-y border-navy-950/10">
                {group.faqs.map((faq) => (
                  <div key={faq.q} className="py-5">
                    <h3 className="font-semibold text-navy-950">{faq.q}</h3>
                    <p className="mt-2 leading-relaxed text-navy-700">{faq.a}</p>
                  </div>
                ))}
              </div>
            </section>
          ))}
          <p className="mt-10 text-center text-navy-700">
            Something else?{" "}
            <Link href="/contact" className="underline underline-offset-2">Send us a message</Link>
            {" or see "}
            <Link href="/pricing" className="underline underline-offset-2">all prices</Link>.
          </p>
        </div>
      </div>
    </SiteShell>
  );
}
