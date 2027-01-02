import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { SiteShell } from "@/components/layout/site-shell";
import { ReelEditor } from "@/features/ai-wedding-reels/reel-editor";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { getReel, reelHref, reelPriceLabel, REELS, reelsHref } from "@/lib/ai-wedding-reels";
import { SITE_NAME } from "@/lib/constants";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => REELS.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reel = getReel((await params).slug);
  if (!reel) return {};
  const title = `${reel.title} Wedding Reel`;
  const description = `${reel.summary} Add your names, dates and venues and download a vertical MP4 for ${reelPriceLabel}.`;
  const image = `/ai-wedding-reels/${reel.scenes[0]?.id}.jpg`;
  return { title: `${title} | ${SITE_NAME}`, description, openGraph: { title, description, type: "website", url: reelHref(reel.slug), siteName: SITE_NAME, images: [{ url: image, width: 480, height: 872, alt: title }] } };
}

export default async function ReelPage({ params }: Props) {
  const reel = getReel((await params).slug);
  if (!reel) notFound();
  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Link href={reelsHref} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-navy-700 underline underline-offset-4"><ArrowLeft size={16} aria-hidden="true" />All reels</Link>
          <h1 className="mt-3 font-display text-3xl text-navy-950 sm:text-5xl">{reel.title} wedding reel</h1>
          <p className="mb-10 mt-4 max-w-2xl text-navy-700">{reel.summary} Change any detail and watch the film update. {reelPriceLabel} when you&rsquo;re happy with it.</p>
          <ReelEditor slug={reel.slug} />
        </div>
      </div>
    </SiteShell>
  );
}
