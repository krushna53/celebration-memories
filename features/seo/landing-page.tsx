import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { SiteShell } from "@/components/layout/site-shell";
import { Button } from "@/components/ui/button";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { SampleEventsGrid } from "@/features/platform/sample-events-grid";
import { CopyMessage } from "@/features/seo/copy-message";
import { getLandingPage, LANDING_PAGES, type LandingPageContent } from "@/features/seo/landing-pages";
import { StartBuildingButton } from "@/features/start/start-building-button";
import { weddingDesignsHref, weddingInvitationsHref, weddingPreviewCatalog } from "@/features/weddings/preview-catalog";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { buildBreadcrumbJsonLd, buildFaqJsonLd, JsonLd } from "@/lib/structured-data";

const WEDDING_SHOWCASE = ["punjabi-phulkari", "royal-rajasthani", "maharashtrian-tradition", "south-indian-heritage", "christian-elegance", "modern-luxury"];

export function landingPageMetadata(slug: string): Metadata {
  const page = getLandingPage(slug);
  const title = `${page.title} | ${SITE_NAME}`;
  return {
    title,
    description: page.description,
    openGraph: {
      title: page.title,
      description: page.description,
      type: "website",
      url: `/${page.slug}`,
      siteName: SITE_NAME,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: SITE_NAME }],
    },
    twitter: { card: "summary_large_image", title: page.title, description: page.description, images: ["/opengraph-image"] },
  };
}

/** One search landing page; all of its words come from features/seo/landing-pages.ts. */
export function LandingPage({ slug }: { slug: string }) {
  const page = getLandingPage(slug);
  const related = LANDING_PAGES.filter((item) => item.slug !== slug);

  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin>
      <JsonLd data={buildFaqJsonLd(page.faqs)} />
      <JsonLd data={buildBreadcrumbJsonLd([{ name: SITE_NAME, url: SITE_URL }, { name: page.linkLabel, url: `${SITE_URL}/${slug}` }])} />

      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <header className="mx-auto max-w-3xl px-4 text-center sm:px-6">
          <p className="text-xs uppercase tracking-[0.3em] text-gold-600">{page.eyebrow}</p>
          <h1 className="mt-3 font-display text-3xl leading-tight text-navy-950 sm:text-5xl">{page.heading}</h1>
          <p className="mt-5 text-navy-700">{page.intro}</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <StartCta start={page.start} />
            <Button asChild variant="outline" size="lg">
              <Link href={page.secondary.href}>{page.secondary.label}</Link>
            </Button>
          </div>
        </header>

        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          {page.messages ? <Messages messages={page.messages} /> : null}
          {page.showcase === "wedding-designs" ? <WeddingDesigns /> : null}
          {page.showcase === "sample-events" ? (
            <section className="mt-16" aria-labelledby="samples-heading">
              <h2 id="samples-heading" className="text-center font-display text-2xl text-navy-950 sm:text-3xl">Open a live sample</h2>
              <div className="mt-8"><SampleEventsGrid /></div>
            </section>
          ) : null}

          <section className="mt-16" aria-labelledby="details-heading">
            <h2 id="details-heading" className="text-center font-display text-2xl text-navy-950 sm:text-3xl">
              {page.messages ? "Tips for inviting on WhatsApp" : "What you get"}
            </h2>
            <div className={`mt-8 grid gap-5 sm:grid-cols-2 ${page.sections.length % 3 === 0 ? "lg:grid-cols-3" : ""}`}>
              {page.sections.map((section) => (
                <div key={section.heading} className="rounded-2xl border border-navy-950/10 bg-white p-6">
                  <h3 className="font-display text-xl text-navy-950">{section.heading}</h3>
                  <p className="mt-2 leading-relaxed text-navy-700">{section.body}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-16" aria-labelledby="steps-heading">
            <h2 id="steps-heading" className="text-center font-display text-2xl text-navy-950 sm:text-3xl">
              {page.messages ? "When to send what" : "How it works"}
            </h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {page.steps.map((step, index) => (
                <li key={step.title} className="border-t-2 border-gold-500 pt-4">
                  <h3 className="font-display text-xl text-navy-950">{index + 1}. {step.title}</h3>
                  <p className="mt-2 leading-relaxed text-navy-700">{step.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <section className="mx-auto mt-16 max-w-3xl" aria-labelledby="faq-heading">
            <h2 id="faq-heading" className="text-center font-display text-2xl text-navy-950 sm:text-3xl">Common questions</h2>
            <div className="mt-8 divide-y divide-navy-950/10 border-y border-navy-950/10">
              {page.faqs.map((faq) => (
                <div key={faq.q} className="py-5">
                  <h3 className="font-semibold text-navy-950">{faq.q}</h3>
                  <p className="mt-2 leading-relaxed text-navy-700">{faq.a}</p>
                </div>
              ))}
            </div>
            <p className="mt-5 text-center text-sm text-navy-700">
              <Link href="/pricing" className="underline underline-offset-2">See all prices</Link>
            </p>
          </section>

          <div className="mt-16 rounded-3xl bg-navy-950 px-6 py-10 text-center text-ivory-50 sm:px-10">
            <h2 className="font-display text-2xl sm:text-3xl">Start now and see it before you pay</h2>
            <div className="mt-6 flex justify-center"><StartCta start={page.start} /></div>
          </div>

          <nav className="mt-14" aria-labelledby="related-heading">
            <h2 id="related-heading" className="text-center font-display text-xl text-navy-950">More to explore</h2>
            <ul className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm">
              {related.map((item) => (
                <li key={item.slug}>
                  <Link href={`/${item.slug}`} className="text-navy-800 underline underline-offset-4 hover:text-gold-700">{item.linkLabel}</Link>
                </li>
              ))}
              <li>
                <Link href="/ai-invitation-image" className="text-navy-800 underline underline-offset-4 hover:text-gold-700">Free AI Invitation Image</Link>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </SiteShell>
  );
}

function StartCta({ start }: { start: LandingPageContent["start"] }) {
  if (start.kind === "event") return <StartBuildingButton size="lg">{start.label}</StartBuildingButton>;
  return (
    <Button asChild size="lg">
      <Link href={`${weddingInvitationsHref}/websites/create`}>{start.label}</Link>
    </Button>
  );
}

function WeddingDesigns() {
  const designs = weddingPreviewCatalog.filter((design) => WEDDING_SHOWCASE.includes(design.slug));
  return (
    <section className="mt-16" aria-labelledby="designs-heading">
      <h2 id="designs-heading" className="text-center font-display text-2xl text-navy-950 sm:text-3xl">Wedding invitation designs</h2>
      <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3">
        {designs.map((design) => (
          <li key={design.slug}>
            <Link href={`${weddingDesignsHref}/${design.slug}`} className="group block overflow-hidden rounded-2xl border border-navy-950/10 bg-white">
              <Image
                src={`/punjabi-wedding/${design.cardImage ?? design.image}`}
                alt={`${design.label} wedding invitation artwork`}
                width={768}
                height={512}
                className="aspect-[3/2] w-full object-cover"
              />
              <span className="block px-4 py-3 font-display text-navy-950 group-hover:underline sm:text-lg">{design.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-center text-sm text-navy-700">
        <Link href={weddingDesignsHref} className="underline underline-offset-2">See all {weddingPreviewCatalog.length} designs</Link>
        {" or "}
        <Link href="/wedding/webpages" className="underline underline-offset-2">open the sample wedding websites</Link>
      </p>
    </section>
  );
}

function Messages({ messages }: { messages: NonNullable<LandingPageContent["messages"]> }) {
  return (
    <section className="mt-14" aria-labelledby="messages-heading">
      <h2 id="messages-heading" className="text-center font-display text-2xl text-navy-950 sm:text-3xl">Copy a message</h2>
      <div className="mt-8 grid items-start gap-5 md:grid-cols-2">
        {messages.map((message) => (
          <article key={message.title} className="flex flex-col rounded-2xl border border-navy-950/10 bg-white p-6">
            <h3 className="font-display text-xl text-navy-950">{message.title}</h3>
            <p lang={message.lang} className="mt-3 whitespace-pre-line leading-relaxed text-navy-800">{message.text}</p>
            <CopyMessage text={message.text} label={message.title} />
          </article>
        ))}
      </div>
    </section>
  );
}
