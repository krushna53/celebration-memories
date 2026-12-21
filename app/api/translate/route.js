// Google Translate for the invitation language switch (Sacred Garden and the studio's demo invitations).
// Needs GOOGLE_TRANSLATE_API_KEY. Moved from krushna-53-invitations' netlify/functions/translate.mjs.
import { serveTranslation } from "@/features/invite-studio/lib/google-translate-service.mjs";

export const dynamic = "force-dynamic";

const handle = (request) => serveTranslation(request);
export { handle as GET, handle as POST };
