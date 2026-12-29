import type { AdminRole } from "@/services/admin-auth";
import type { EventSegment } from "@/lib/event-segment";

/**
 * Single source of truth for what a "client" admin (the event host) can
 * reach, vs. what's reserved for "owner" (Krushna Web Works). Every
 * owner-only page/action checks against this list — see
 * requireOwner() below and app/admin/(dashboard)/layout.tsx.
 *
 * To give clients access to something else (e.g. Check-In, so a family
 * member can check guests in at the door), just add its path here.
 */
export const CLIENT_ALLOWED_PATHS: readonly string[] = [
  "/admin",
  "/admin/apps",
  "/admin/privacy",
  "/admin/event-settings",
  "/admin/edit-unlock",
  "/admin/wedding-design",
  "/admin/team",
  "/admin/templates",
  "/admin/invitees",
  "/admin/rsvp-form",
  "/admin/event-whatsapp",
  "/admin/gallery",
  "/admin/timeline",
  "/admin/event-day",
  "/admin/session-attendees",
  "/admin/memories",
  "/admin/media-library",
  "/admin/planner",
  "/admin/games",
  "/admin/share-image",
  "/admin/ai-image",
  "/admin/ai-video",
  "/admin/slideshow",
  "/admin/reels",
  "/admin/life-story",
  "/admin/video-editor",
  "/admin/domain-search",
  "/admin/payment-settings-request",
  "/admin/rsvp-payments",
  "/admin/session-organizers",
  "/admin/organizers",
  "/admin/branding",
  "/admin/mailer",
  "/admin/backups",
  "/admin/recycle-bin",
  "/admin/delete-account",
  "/admin/help",
];

/**
 * Event-website pages hidden from the nav for a Business Owner (a client
 * admin whose sign-up role is business_owner, lib/signup-role.ts) — they
 * mainly use the Event Mailer, so the event-site tools are left out.
 */
export const BUSINESS_OWNER_HIDDEN_PATHS: readonly string[] = [
  "/admin/privacy",
  "/admin/event-settings",
  "/admin/team",
  "/admin/templates",
  "/admin/invitees",
  "/admin/event-whatsapp",
  "/admin/gallery",
  "/admin/timeline",
  "/admin/event-day",
  "/admin/session-attendees",
  "/admin/memories",
  "/admin/media-library",
  "/admin/planner",
  "/admin/games",
  "/admin/share-image",
];

/**
 * A session_organizer (#63) is scoped even narrower than "client" —
 * just their own assigned session(s)' attendee list + payments, mostly
 * read-only. No Overview, no Event Settings, no anything else — this is
 * a genuinely separate, much shorter allow-list, not a subset check
 * against CLIENT_ALLOWED_PATHS.
 *
 * "/admin/payment-settings-request" is deliberately NOT in this list —
 * it stays out of the top nav (that generic tab, shared with
 * owner/client, has no session context to link to) even though a
 * session_organizer CAN reach it directly with a ?scheduleItemId= for
 * their own assigned session (#106) — that page does its own
 * assignment check (getAssignedSessionIds) regardless of nav
 * visibility, and features/admin/my-sessions links there per-session
 * with the id already filled in.
 */
export const SESSION_ORGANIZER_ALLOWED_PATHS: readonly string[] = ["/admin/my-sessions", "/admin/help"];

/**
 * An organizer (#105) sits between "client" and "session_organizer" —
 * real management access (not read-only), but confined to one whole
 * event's Invitees, Gallery, Timeline, and Check-In. No Overview cards,
 * no Event Settings, no billing, no AI tools, no "/admin/organizers"
 * itself (an organizer can't manage other organizers). See
 * services/admin-auth.ts's requireAdminForOrganizerArea for the
 * matching Server Action gate, and shouldRedirectOrganizerAway below
 * for the direct-navigation guard applied to every page this list
 * excludes.
 */
export const ORGANIZER_ALLOWED_PATHS: readonly string[] = [
  "/admin",
  "/admin/invitees",
  "/admin/gallery",
  "/admin/timeline",
  "/admin/checkin",
  "/admin/help",
];

/**
 * A reviewer (added 2026-11-10) is a team member who can only view RSVPs
 * (the read-only /admin/rsvps list, Overview's RSVP numbers, the printable
 * /admin/report) and approve or reject guest memories. Unlike the other
 * lists this one is also enforced centrally: resolveAdminEvent (every
 * dashboard page resolves its event through it) sends a reviewer on any
 * other path back to /admin — see isReviewerPathAllowed below. Server
 * Actions are gated separately by requireAdminForReviewerArea.
 */
export const REVIEWER_ALLOWED_PATHS: readonly string[] = [
  "/admin",
  "/admin/rsvps",
  "/admin/memories",
  "/admin/report",
  "/admin/help",
];

/** Whether a reviewer may open `path` (pathname, query string ignored). */
export function isReviewerPathAllowed(path: string): boolean {
  const pathname = path.split("?")[0]?.replace(/\/+$/, "") || "/admin";
  return REVIEWER_ALLOWED_PATHS.includes(pathname);
}

/**
 * Event-day Check-In for a client host on a corporate event — the host is
 * usually the organiser running the registration desk itself, so Check-In
 * opens up for them there. Family events keep Check-In for owner +
 * organizer only. Used by the nav, the page guard and the Server Action
 * gate (services/admin-auth.ts) so all three layers agree.
 */
export function clientMayCheckIn(role: AdminRole, segment: EventSegment): boolean {
  return role === "client" && segment === "corporate";
}

export function isPathAllowedForRole(path: string, role: AdminRole): boolean {
  if (role === "owner") return true;
  if (role === "session_organizer") return SESSION_ORGANIZER_ALLOWED_PATHS.includes(path);
  if (role === "organizer") return ORGANIZER_ALLOWED_PATHS.includes(path);
  if (role === "reviewer") return REVIEWER_ALLOWED_PATHS.includes(path);
  return CLIENT_ALLOWED_PATHS.includes(path);
}

/**
 * Whether `admin` should be redirected away from a page carrying real
 * guest PII or financial data if they navigate to it directly by URL —
 * nav filtering alone (isPathAllowedForRole) only hides the link, it
 * doesn't stop a direct visit. Server Action mutations are already
 * blocked for session_organizer at the source (requireAdminForEvent in
 * services/admin-auth.ts rejects the role outright), so this is about
 * closing the read-only info leak on the highest-sensitivity pages
 * specifically (full invitee list, payment credentials, every guest's
 * payment across the whole event) — not yet applied to every lower-
 * sensitivity page (Gallery, Timeline, Templates, Games, Planner, etc.),
 * which remains a known follow-up.
 */
export function shouldRedirectSessionOrganizerAway(role: AdminRole): boolean {
  return role === "session_organizer";
}

/**
 * Same reasoning as shouldRedirectSessionOrganizerAway above, for the
 * organizer role (#105): nav-hiding alone (isPathAllowedForRole) only
 * hides a link, it doesn't stop a direct visit to a page outside
 * ORGANIZER_ALLOWED_PATHS. Applied on every admin page that already
 * carries the session_organizer redirect, except Invitees/Gallery/
 * Timeline/Check-In/Help, which organizer is actually allowed to see.
 * A separate function (not folded into shouldRedirectSessionOrganizerAway)
 * so each caller can redirect to a sensible home for that role —
 * session_organizer goes to /admin/my-sessions, organizer goes to
 * /admin/invitees.
 */
export function shouldRedirectOrganizerAway(role: AdminRole): boolean {
  return role === "organizer";
}
