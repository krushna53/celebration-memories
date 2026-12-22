// AI wedding / love-story reels by Grok (xAI) for /wedding-invitations/reels/ai and /wedding-invitations/create/story. Moved from
// krushna-53-invitations' netlify/functions/ai-video.mjs. Needs XAI_API_KEY and AI_VIDEO_ACCESS_CODE
// (16+ characters); XAI_MANAGEMENT_API_KEY + XAI_TEAM_ID show the remaining credits.
import { serveAiVideo } from "@/features/invite-studio/lib/ai-video-service.mjs";
import { aiVideoStore } from "@/features/invite-studio/lib/stores.mjs";
import { tooManyRequests } from "@/features/invite-studio/lib/rate-limit.mjs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(request) {
  const limited = tooManyRequests(request);
  if (limited) return limited;
  return serveAiVideo(request, {
    store: await aiVideoStore(),
    apiKey: process.env.XAI_API_KEY ?? "",
    accessCode: process.env.AI_VIDEO_ACCESS_CODE ?? "",
    managementKey: process.env.XAI_MANAGEMENT_API_KEY ?? "",
    teamId: process.env.XAI_TEAM_ID ?? "",
    allowLocalAccess: process.env.NODE_ENV !== "production", // free on your own machine
    allowPublicAccess: false, // paid: only with the owner's access code
  });
}
export { handle as GET, handle as HEAD, handle as POST };
