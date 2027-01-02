import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SiteShell } from "@/components/layout/site-shell";
import { Button } from "@/components/ui/button";
import { ReelEditor } from "@/features/ai-wedding-reels/reel-editor";
import { ResumeReelPayment } from "@/features/ai-wedding-reels/resume-reel-payment";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { getReel, reelHref } from "@/lib/ai-wedding-reels";
import { BUILDER, SITE_NAME } from "@/lib/constants";
import { checkReelOrder, editableUntil } from "@/services/ai-wedding-reels";

export const dynamic = "force-dynamic";
// The address is the customer's key to their reel, so it isn't passed on to other sites either.
export const metadata: Metadata = { title: `Your wedding reel | ${SITE_NAME}`, robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ReelOrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const order = await checkReelOrder(token);
  const reel = order && getReel(order.reel_slug);
  if (!order || !reel) notFound();

  const until = editableUntil(order);
  const editable = Date.now() < until;
  const untilLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(until);
  const heading = {
    paid: { title: "Your reel, ready to download", text: editable ? `Payment received, thank you. Download your reel below. You can change the details and download it again until ${untilLabel}.` : "You can download your reel whenever you like. The time for changing its details has ended." },
    pending: { title: "Finish your order", text: "Your details are saved. If you’ve just paid, refresh this page in a moment." },
    expired: { title: "This order wasn’t paid for", text: "If money has left your account, message us and we’ll sort it out. Otherwise you can order again." },
  }[order.status];

  return (
    <SiteShell honoreeName={SITE_NAME} navLinks={PLATFORM_NAV_LINKS} footerVariant="minimal">
      <div className="min-h-[70vh] bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h1 className="font-display text-3xl text-navy-950 sm:text-5xl">{heading.title}</h1>
          <p className="mb-10 mt-3 max-w-2xl text-navy-700">{heading.text}</p>
          {order.status === "paid" ? <ReelEditor slug={reel.slug} initial={order.details} paid={{ token, editable }} /> : null}
          {order.status === "pending" ? <ResumeReelPayment token={token} price={`₹${(order.amount_paise / 100).toLocaleString("en-IN")}`} /> : null}
          {order.status === "expired" ? <Button asChild size="lg"><Link href={reelHref(reel.slug)}>Order again</Link></Button> : null}
          <p className="mt-10 text-sm text-navy-700">Need help? <a href={BUILDER.whatsappUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Message us on WhatsApp</a>.</p>
        </div>
      </div>
    </SiteShell>
  );
}
