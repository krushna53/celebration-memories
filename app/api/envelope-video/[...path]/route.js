// Grok re-letters the envelope film's wax seal for the Sacred Garden create page (/wedding-invitations/websites/create).
// Needs XAI_API_KEY, and AI_VIDEO_ACCESS_CODE for use outside localhost.
import { serveEnvelopeVideo } from "@/features/sacred-garden/lib/envelope-video-service.mjs";
import { envelopeStores } from "@/features/sacred-garden/lib/stores.mjs";
import { tooManyRequests } from "@/features/invite-studio/lib/rate-limit.mjs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(request) {
  const limited = tooManyRequests(request);
  if (limited) return limited;
  return serveEnvelopeVideo(request, {
    ...(await envelopeStores()),
    apiKey: process.env.XAI_API_KEY ?? "",
    accessCode: process.env.AI_VIDEO_ACCESS_CODE ?? "",
    allowLocalAccess: process.env.NODE_ENV !== "production", // free on your own machine
    openAccess: false, // paid: only with the owner's access code, like the AI reels
    // most new films per day for everyone together (about ₹7 each); ENVELOPE_FILM_DAILY_LIMIT=0 turns the cap off
    dailyLimit: Number.isFinite(Number(process.env.ENVELOPE_FILM_DAILY_LIMIT ?? 20)) ? Number(process.env.ENVELOPE_FILM_DAILY_LIMIT ?? 20) : 20,
  });
}
export { handle as GET, handle as HEAD, handle as POST };
