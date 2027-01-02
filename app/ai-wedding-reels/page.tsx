import type { Metadata } from "next";
import Link from "next/link";

import { SiteShell } from "@/components/layout/site-shell";
import { Button } from "@/components/ui/button";
import { SamplePlayer } from "@/features/ai-wedding-reels/sample-player";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { REEL_EDIT_DAYS, reelHref, reelPriceLabel, REELS, reelsHref } from "@/lib/ai-wedding-reels";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { buildBreadcrumbJsonLd, buildFaqJsonLd, JsonLd } from "@/lib/structured-data";

const title = "AI 3D Wedding Reels: Your Names in an Animated Film";
const description = `Choose an animated wedding film set in Jaipur, Kerala, Goa, Kashmir and more. Add your names, dates and venues, then download a vertical MP4. ${reelPriceLabel} each.`;
export const metadata: Metadata = {
  title: `${title} | ${SITE_NAME}`,
  description,
  openGraph: { title, description, type: "website", url: reelsHref, siteName: SITE_NAME, images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: SITE_NAME }] },
};

const STEPS = [
  { title: "Pick a place", body: "Play the films below and choose the one that feels like your wedding." },
  { title: "Add your details", body: "Change the names, dates, venues and lines. You see each change on the film straight away, before you pay." },
  { title: "Pay and download", body: `Pay ${reelPriceLabel} once and download your MP4 straight away, with no watermark. Then send it on WhatsApp or post it as a reel.` },
];

const FAQS = [
  { q: "What can I change?", a: "All the words: names, invitation line, functions, dates, times, venues, dress code and the closing card. You can use English, Hindi or type in another language, and turn the music off. In the Udaipur film you can also leave out functions you aren't having." },
  { q: "Will the couple in the film look like us?", a: "No. The bride and groom are animated characters made with AI, and they look the same for everyone who picks that film. Your names and details make it yours." },
  { q: "What do I get?", a: "A full HD vertical MP4 (1080 × 1920) with no watermark, downloaded straight after paying. It is about 20 seconds long, or up to 53 seconds for the Udaipur film. It suits WhatsApp, Instagram Reels and Status." },
  { q: "Can I fix a mistake after paying?", a: `Yes. You can change the details and make the video again for ${REEL_EDIT_DAYS} days after paying. We also email you a link back to your reel.` },
  { q: "Do I need an app or an account?", a: "No. Everything works in an up-to-date Chrome, Edge or Safari. The video is made on your own phone or computer, which takes a few minutes." },
];

export default function AiWeddingReelsPage() {
  const [sample, ...others] = REELS;
  if (!sample) return null;
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin>
      <JsonLd data={buildFaqJsonLd(FAQS)} />
      <JsonLd data={buildBreadcrumbJsonLd([{ name: SITE_NAME, url: SITE_URL }, { name: "AI 3D Wedding Reels", url: SITE_URL + reelsHref }])} />
      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-20">
          <header>
            <h1 className="font-display text-4xl leading-tight text-navy-950 sm:text-6xl">Your wedding, as an animated film</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-navy-700">
              Pick a film set somewhere beautiful in India, add your names, dates and venues, and send it to your guests. Each reel is {reelPriceLabel}.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><a href="#places">Choose a place</a></Button>
              <Button asChild size="lg" variant="outline"><Link href={reelHref(sample.slug)}>Edit this sample</Link></Button>
            </div>
            <p className="mt-8 max-w-xl text-navy-700"><strong className="font-medium text-navy-950">{sample.title}.</strong> {sample.summary} Shown here in Hindi.</p>
          </header>
          <div className="mx-auto w-full max-w-[340px]"><SamplePlayer slug={sample.slug} hindi /></div>
        </div>

        <section id="places" className="mx-auto mt-24 max-w-6xl scroll-mt-24 px-4 sm:px-6">
          <h2 className="font-display text-3xl text-navy-950 sm:text-4xl">{others.length} places across India</h2>
          <p className="mt-3 text-navy-700">Tap a film to play it. The couples and venues are made up.</p>
          <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-5">
            {others.map((reel) => (
              <li key={reel.slug} className="flex flex-col">
                <SamplePlayer slug={reel.slug} />
                <h3 className="mt-4 font-display text-lg leading-snug text-navy-950">{reel.title}</h3>
                <p className="mt-1 text-sm text-navy-700">{reel.place}</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                  <span className="text-navy-950">{reelPriceLabel}</span>
                  <Link href={reelHref(reel.slug)} aria-label={`Add your details to ${reel.title}`} className="inline-flex min-h-11 items-center text-sm font-medium text-navy-950 underline underline-offset-4">Add your details</Link>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
          <h2 className="font-display text-3xl text-navy-950 sm:text-4xl">How it works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="border-t border-gold-600 pt-5">
                <h3 className="font-display text-xl text-navy-950">{i + 1}. {step.title}</h3>
                <p className="mt-2 text-navy-700">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto mt-24 max-w-3xl px-4 sm:px-6">
          <h2 className="font-display text-3xl text-navy-950 sm:text-4xl">Questions</h2>
          <dl className="mt-8 divide-y divide-navy-950/10">
            {FAQS.map((faq) => (
              <div key={faq.q} className="py-5"><dt className="font-medium text-navy-950">{faq.q}</dt><dd className="mt-2 text-navy-700">{faq.a}</dd></div>
            ))}
          </dl>
          <p className="mt-8 text-navy-700">
            Want a page with maps and RSVP too? <Link href="/wedding-invitation-website" className="text-navy-950 underline underline-offset-4">Make a wedding website</Link>, or turn your own photos into <Link href="/wedding-invitation-video" className="text-navy-950 underline underline-offset-4">a wedding video</Link>.
          </p>
        </section>
      </div>
    </SiteShell>
  );
}
