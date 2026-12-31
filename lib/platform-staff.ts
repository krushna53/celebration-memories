import type { AdminRole } from "@/services/admin-auth";

/**
 * Platform admins by area: people the owner appoints to look after event
 * accounts, business accounts, or both (platform_staff table). Pure rules,
 * shared by the nav, the pages, the server and tests/platform-staff.cjs.
 *
 * A staff role is separate from AdminRole (lib/admin-roles.ts): it opens
 * only the pages below and never anyone's event, mailer or media.
 */
export type StaffArea = "event" | "business";

export const STAFF_AREAS: readonly { area: StaffArea; label: string; description: string; path: string }[] = [
  { area: "event", label: "Event admin", description: "Sees the event host accounts and when they last signed in.", path: "/admin/event-accounts" },
  { area: "business", label: "Business admin", description: "Sees the business accounts (companies and vendors) and when they last signed in.", path: "/admin/companies" },
];

export function isStaffArea(value: unknown): value is StaffArea {
  return value === "event" || value === "business";
}

/** The admin pages these areas open. */
export function staffPaths(areas: readonly StaffArea[]): string[] {
  return STAFF_AREAS.filter((a) => areas.includes(a.area)).map((a) => a.path);
}

const ROLE_LABELS: Record<AdminRole, string> = {
  owner: "Owner · Full admin",
  client: "Event host",
  session_organizer: "Session Organizer",
  organizer: "Organizer",
  reviewer: "Reviewer",
};

/** The one label in the dashboard header saying what this login is. An admin role wins over the person's own account type. */
export function accountLabel({ role, areas, isBusinessOwner }: { role: AdminRole; areas: readonly StaffArea[]; isBusinessOwner: boolean }): string {
  if (role === "owner") return ROLE_LABELS.owner;
  return staffLabel(areas) ?? (isBusinessOwner ? "Business account" : ROLE_LABELS[role]);
}

/** What the owner's lists call a login: every type that applies, admin role first. Empty = no event, no business account and no admin role. */
export function accountTypes({ role, areas, business, event }: { role: string | null; areas: readonly StaffArea[]; business: boolean; event: boolean }): string[] {
  if (role === "owner") return ["Owner"];
  const staff = staffLabel(areas);
  return [...(staff ? [staff] : []), ...(business ? ["Business account"] : []), ...(event ? ["Event host"] : [])];
}

/** "Event admin", "Business admin" or "Event & Business admin". */
export function staffLabel(areas: readonly StaffArea[]): string | null {
  if (areas.includes("event") && areas.includes("business")) return "Event & Business admin";
  return STAFF_AREAS.find((a) => areas.includes(a.area))?.label ?? null;
}
