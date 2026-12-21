// Shared by /api/invitation, /api/invitation/<id>[/image] and /i/<id> (one handler, as the old Netlify Function).
import { serveInvitation } from "./invitation-service.mjs";
import { invitationStore } from "./stores.mjs";

export async function handleInvitation(request) {
  try { return await serveInvitation(request, await invitationStore()); }
  catch { return Response.json({ error: "Could not save or load the invitation. Please try again." }, { status: 503 }); }
}
