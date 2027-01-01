/**
 * The owner's People page (/admin/people): what each login is, and the roles
 * the owner can give or take away. Pure rules, shared by the page, the server
 * and tests/people.cjs.
 */
export type AssignableRole = "company" | "vendor" | "event_admin" | "business_admin";
export type PersonRole = AssignableRole | "owner" | "event_host" | "vendor_removed";

export const ROLE_LABELS: Record<PersonRole, string> = {
  owner: "Owner",
  event_host: "Event host",
  company: "Company",
  vendor: "Vendor",
  vendor_removed: "Vendor (removed)",
  event_admin: "Event admin",
  business_admin: "Business admin",
};

export const ASSIGNABLE_ROLES: readonly { role: AssignableRole; description: string; confirmGive?: string; confirmRemove: string }[] = [
  {
    role: "company",
    description: "Business account with its own Event Mailer.",
    confirmGive: "They get their own Event Mailer and the short company menu, which leaves out event pages. Their events are kept.",
    confirmRemove: "They can no longer open the Event Mailer, and its automatic emails stop. Nothing they saved is deleted.",
  },
  {
    role: "vendor",
    description: "Lists a business (photographer, caterer, decorator…) on the marketplace.",
    confirmRemove: "They can't open the vendor dashboard and their listing goes offline. Nothing is deleted, and you can give the role back later.",
  },
  { role: "event_admin", description: "Sees the list of event accounts.", confirmRemove: "They can no longer see the list of event accounts." },
  { role: "business_admin", description: "Sees the list of company accounts.", confirmRemove: "They can no longer see the list of company accounts." },
];

export function isAssignableRole(value: unknown): value is AssignableRole {
  return ASSIGNABLE_ROLES.some(({ role }) => role === value);
}

export interface PersonFacts {
  isOwner: boolean;
  hostsEvents: boolean;
  isCompany: boolean;
  isVendor: boolean;
  vendorRemoved: boolean;
  staffAreas: readonly string[];
}

/**
 * Every platform role a login has; the owner is just the owner. Helpers on someone else's event
 * (organizer, session organizer, reviewer) are the host's to manage on their Team page, so they aren't roles here;
 * nor is having made a standalone form (/forms).
 */
export function personRoles(p: PersonFacts): PersonRole[] {
  if (p.isOwner) return ["owner"];
  const roles: PersonRole[] = [];
  if (p.staffAreas.includes("event")) roles.push("event_admin");
  if (p.staffAreas.includes("business")) roles.push("business_admin");
  if (p.hostsEvents) roles.push("event_host");
  if (p.isCompany) roles.push("company");
  if (p.isVendor) roles.push(p.vendorRemoved ? "vendor_removed" : "vendor");
  return roles;
}
