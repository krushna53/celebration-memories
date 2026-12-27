import Link from "next/link";
import { redirect } from "next/navigation";

import { TokenPacks } from "@/features/admin/video-tokens/token-packs";
import { tokensLabel, videoTokensFor } from "@/lib/video-tokens";
import { getCurrentAdmin } from "@/services/admin-auth";
import {
  outstandingVideoTokens,
  reconcileVideoTokenOrder,
  settleOpenVideoTokenOrders,
  videoTokenBalance,
  videoTokenHistory,
  videoTokensOnSale,
  type VideoTokenEntry,
} from "@/services/video-tokens";

export const dynamic = "force-dynamic";

const PAYMENT_NOTE: Record<string, string> = {
  paid: "Payment received. Your tokens are ready to use.",
  pending: "We're still waiting for your payment to be confirmed. Refresh this page in a moment.",
  expired: "That payment wasn't completed, so nothing was charged. You can try again below.",
  review: "Your payment was received but needs a manual check. Please contact us.",
  unknown: "We couldn't find that payment.",
};

const WHAT: Record<VideoTokenEntry["what"], string> = {
  bought: "Bought tokens",
  slideshow: "Slideshow video",
  video_edit: "Video Editor video",
  guest_reel: "Guest reel",
};

const dateLabel = (iso: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** Buy video tokens, see the balance and what it was spent on. Also Cashfree's return page (?order=). */
export default async function VideoTokensPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  if (admin.role !== "client" && admin.role !== "owner") redirect("/admin");

  const { order } = await searchParams;
  const payment = order ? ((await reconcileVideoTokenOrder(order, admin.id).catch(() => "pending" as const)) ?? "unknown") : null;
  await settleOpenVideoTokenOrders(admin.id);
  const [balance, history, onSale, outstanding] = await Promise.all([
    videoTokenBalance(admin.id),
    videoTokenHistory(admin.id),
    videoTokensOnSale(),
    admin.role === "owner" ? outstandingVideoTokens() : null,
  ]);

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl text-navy-950">Video Tokens</h1>
      <p className="mt-1 text-sm text-navy-700/70">
        Every event includes some videos. After those, tokens pay for more slideshow videos, Video Editor videos and guest reels.
      </p>

      {payment ? (
        <p role="status" className={`mt-4 rounded-lg border p-3 text-sm ${payment === "paid" ? "border-green-700/30 bg-green-50 text-green-900" : "border-amber-700/30 bg-amber-50 text-amber-900"}`}>
          {PAYMENT_NOTE[payment]}
        </p>
      ) : null}

      <section className="mt-6 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="text-sm text-navy-700/70">Your balance</h2>
        <p className="font-display text-3xl text-navy-950">{tokensLabel(balance)}</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-navy-700/80">
          <li>
            1 token makes up to 30 seconds of video. A 1-minute video uses {videoTokensFor(60)}.
          </li>
          <li>Tokens don&rsquo;t expire and work on every event you host.</li>
          <li>If a video fails, its tokens come back by themselves.</li>
        </ul>
        {outstanding !== null ? (
          <p className="mt-3 rounded-lg bg-ivory-50 p-3 text-sm text-navy-950">
            As the platform owner you don&rsquo;t need tokens. Hosts hold {tokensLabel(outstanding)} they haven&rsquo;t used yet, up to{" "}
            {Math.ceil((outstanding * 35) / 60)} minutes of video: keep at least that much credit in Shotstack.
          </p>
        ) : null}
      </section>

      {admin.role === "client" ? (
        <section className="mt-6 rounded-xl border border-navy-950/10 bg-ivory-50 p-5">
          {onSale ? <TokenPacks /> : <p className="text-sm text-navy-950">Tokens can&rsquo;t be bought right now. Please try again later or <Link href="/contact" className="underline">contact us</Link>.</p>}
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="font-display text-lg text-navy-950">History</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-navy-700/70">Nothing yet. Tokens you buy and use will be listed here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-navy-950/10 rounded-xl border border-navy-950/10 bg-white">
            {history.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <span>
                  <span className="block text-navy-950">
                    {WHAT[entry.what]}
                    {entry.amountInr !== null ? ` for ₹${entry.amountInr.toLocaleString("en-IN")}` : ""}
                  </span>
                  <span className="block text-xs text-navy-700/60">{dateLabel(entry.at)}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums text-navy-950">
                  {entry.refunded ? "Failed, tokens returned" : `${entry.what === "bought" ? "+" : "−"}${tokensLabel(entry.tokens)}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
