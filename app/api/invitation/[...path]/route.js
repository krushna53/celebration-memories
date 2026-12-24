// Shared card / video invitations: save (POST /api/invitation), read (/api/invitation/<id>, …/image)
// and the link-preview page guests open (/i/<id>). Moved from krushna-53-invitations.
import { handleInvitation } from "@/features/invite-studio/lib/invitation-route.mjs";

export const dynamic = "force-dynamic";
export { handleInvitation as GET, handleInvitation as HEAD, handleInvitation as POST };
