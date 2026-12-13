import Image from "next/image";
import Link from "next/link";
import { SiteShell } from "@/components/layout/site-shell";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { SITE_NAME } from "@/lib/constants";
import { notFound } from "next/navigation";
import { PUNJABI_DEMO_SLUG } from "@/features/client-access/wedding-fields";
import { weddingPreviewCatalog } from "@/features/weddings/preview-catalog";

export const metadata = { title: "EveryMoment wedding previews", robots: { index: false, follow: false } };

export default async function WeddingDesigns({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug !== PUNJABI_DEMO_SLUG) notFound();

  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} showLogin hideChatWidget>
      <div className="min-h-screen bg-[#fff8ea] px-4 pb-10 pt-24 text-stone-900 sm:px-8 sm:pb-16 sm:pt-28">
        <div className="mx-auto max-w-6xl">
          <h1 className="mt-3 max-w-2xl font-display text-4xl sm:text-6xl">Wedding invitation previews</h1>
          <p className="mt-3 max-w-xl text-stone-700">Explore ten invitations using the same Simran and Arjun demo details.</p>
          <Link className="mt-4 inline-block text-sm font-semibold text-[#70252b] underline" href={`/events/${slug}/edit`}>Open the editor</Link>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {weddingPreviewCatalog.map((design) => (
              <li key={design.slug} className="overflow-hidden rounded-2xl border border-[#b38a4966] bg-white">
                <Link className="group block focus-visible:outline focus-visible:outline-offset-[-3px]" href={`/events/${slug}/designs/${design.slug}`}>
                  <Image src={`/punjabi-wedding/${design.image}`} alt="" width={768} height={512} sizes="(min-width: 1024px) 370px, (min-width: 640px) 50vw, 100vw"
                    className="aspect-[3/2] w-full object-cover" />
                  <div className="flex min-h-16 items-center justify-between gap-3 px-5 py-3">
                    <h2 className="font-display text-xl group-hover:underline">{design.label}</h2>
                    <span className="text-[#70252b]" aria-hidden="true">↗</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </SiteShell>
  );
}
