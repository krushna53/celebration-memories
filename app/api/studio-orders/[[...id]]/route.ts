// Pay to download in the card and reel makers (features/invite-studio/lib/studio-orders.mjs).
// Cashfree keys come from /admin/billing/cashfree; orders are kept in the studio's own store (Netlify Blobs).
import { serveStudioOrder } from "@/features/invite-studio/lib/studio-orders.mjs";
import { tooManyRequests } from "@/features/invite-studio/lib/rate-limit.mjs";
import { studioOrderStore } from "@/features/invite-studio/lib/stores.mjs";
import { createCashfreeOrder, getCashfreeOrder, isCashfreeOrderPaid } from "@/lib/cashfree";
import { SITE_URL } from "@/lib/constants";
import { cashfreeSettings } from "@/services/cashfree-settings";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function handle(request: Request) {
  const limited = tooManyRequests(request, { limit: 10 });
  if (limited) return limited;
  try {
    const settings = await cashfreeSettings();
    return await serveStudioOrder(request, {
      store: await studioOrderStore(),
      cashfree: {
        environment: settings.environment,
        configured: Boolean(settings.appId && settings.secretKey),
        create: createCashfreeOrder, get: getCashfreeOrder, isPaid: isCashfreeOrderPaid,
      },
      siteUrl: SITE_URL,
      allowSandbox: process.env.NODE_ENV !== "production",
    });
  } catch (error) {
    console.error("studio-orders failed:", error);
    return Response.json({ error: "Payments are unavailable right now. Please try again." }, { status: 503 });
  }
}
export { handle as GET, handle as POST };
