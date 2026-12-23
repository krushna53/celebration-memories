// Grok re-letters the envelope film's wax seal for the Sacred Garden create page (/weddings/websites/create).
// Needs XAI_API_KEY, and AI_VIDEO_ACCESS_CODE for use outside localhost. A couple who paid for their website needs no
// code: the page sends its id (x-wedding-id) and it may make the seals included in the price.
import { serveEnvelopeVideo } from "@/features/sacred-garden/lib/envelope-video-service.mjs";
import { envelopeStores } from "@/features/sacred-garden/lib/stores.mjs";
import { GARDEN_TEMPLATE, getGuidedWedding } from "@/features/weddings/guided-store";
import { tooManyRequests } from "@/features/invite-studio/lib/rate-limit.mjs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The website named in the request, only when the signed-in user runs it, it is paid for and editing is open. */
async function paidWebsite(request) {
  const id = request.headers.get("x-wedding-id");
  const found = id ? await getGuidedWedding(id) : null;
  return found?.paid && found.canEdit && found.event.templateSlug === GARDEN_TEMPLATE ? found.event.id : null;
}

async function handle(request) {
  const limited = tooManyRequests(request);
  if (limited) return limited;
  return serveEnvelopeVideo(request, {
    ...(await envelopeStores()),
    apiKey: process.env.XAI_API_KEY ?? "",
    accessCode: process.env.AI_VIDEO_ACCESS_CODE ?? "",
    allowLocalAccess: process.env.NODE_ENV !== "production", // free on your own machine
    website: await paidWebsite(request),
    openAccess: false, // paid: only with the owner's access code, like the AI reels
    // most new films per day for everyone together (about ₹7 each); ENVELOPE_FILM_DAILY_LIMIT=0 turns the cap off
    dailyLimit: Number.isFinite(Number(process.env.ENVELOPE_FILM_DAILY_LIMIT ?? 20)) ? Number(process.env.ENVELOPE_FILM_DAILY_LIMIT ?? 20) : 20,
  });
}
export { handle as GET, handle as HEAD, handle as POST };
