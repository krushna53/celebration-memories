import "server-only";

import { personRoles, type AssignableRole, type PersonRole } from "@/lib/people";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { listLoginActivity } from "@/services/login-activity";
import { listPlatformAccounts, listPlatformStaff, removePlatformStaff } from "@/services/platform-staff";

/** The owner's People page. Callers check for the owner first (the account lists also check in the database). */
export interface Person {
  id: string;
  email: string;
  name: string | null;
  roles: PersonRole[];
  /** Event and listing names. */
  labels: string[];
  /** Shown when they have no role: helps on someone else's event, or made a standalone form. */
  note: string | null;
  /** Has a dashboard login (an admins row), which is what deleting an account works on. */
  hasDashboard: boolean;
  createdAt: string;
  lastSignInAt: string | null;
}

const PAGE_SIZE = 1000;

/** Everyone who helps on someone else's event (organizer, session organizer or reviewer). */
async function listEventHelpers(): Promise<Set<string>> {
  const helpers = new Set<string>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("admin_event_memberships")
      .select("admin_id")
      .neq("role", "client")
      .order("admin_id")
      .order("event_id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Failed to load event teams: ${error.message}`);
    const page = data as { admin_id: string }[];
    for (const row of page) helpers.add(row.admin_id);
    if (page.length < PAGE_SIZE) return helpers;
  }
}

async function listRemovedVendors(): Promise<Set<string>> {
  const { data, error } = await supabaseAdmin().from("business_accounts").select("id").not("removed_at", "is", null);
  if (error) {
    // Before migration 20270101120000 nobody can have been removed.
    console.error("Failed to load removed vendors:", error.message);
    return new Set();
  }
  return new Set((data as { id: string }[]).map((row) => row.id));
}

/** Every login on the platform, newest first. */
export async function listPeople(): Promise<Person[]> {
  const [logins, business, events, staff, helpers, removed] = await Promise.all([
    listLoginActivity(), listPlatformAccounts("business"), listPlatformAccounts("event"), listPlatformStaff(), listEventHelpers(), listRemovedVendors(),
  ]);
  const businessById = new Map(business.map((a) => [a.id, a]));
  const eventsById = new Map(events.map((a) => [a.id, a.labels]));
  const areasById = new Map(staff.map((s) => [s.id, s.areas]));
  return logins
    .map((login) => {
      const account = businessById.get(login.id);
      const eventNames = eventsById.get(login.id) ?? [];
      return {
        id: login.id, email: login.email, name: login.name, createdAt: login.createdAt, lastSignInAt: login.lastSignInAt,
        note: helpers.has(login.id) ? "Helps on an event" : login.kinds.includes("forms") ? "Made a form" : null,
        hasDashboard: login.kinds.includes("admin"),
        labels: [...eventNames, ...(account?.labels ?? [])],
        roles: personRoles({
          isOwner: login.adminRole === "owner",
          hostsEvents: eventNames.length > 0,
          isCompany: account?.kinds.includes("company") ?? false,
          isVendor: account?.kinds.includes("vendor") ?? false,
          vendorRemoved: removed.has(login.id),
          staffAreas: areasById.get(login.id) ?? [],
        }),
      };
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

const SAVE_FAILED = "Couldn't save the role. Please try again.";

/** Gives (`on`) or takes away one role. Nothing the person created is deleted. */
export async function setPersonRole(userId: string, role: AssignableRole, on: boolean, grantedBy: string): Promise<void> {
  const client = supabaseAdmin();
  const { data: auth, error: authError } = await client.auth.admin.getUserById(userId);
  const user = auth?.user;
  if (authError || !user) throw new Error("That account no longer exists.");
  const { data: admin, error: adminError } = await client.from("admins").select("id, role").eq("id", userId).maybeSingle<{ id: string; role: string }>();
  if (adminError) throw new Error(SAVE_FAILED);
  if (admin?.role === "owner") throw new Error("The platform owner's roles can't be changed.");

  const email = user.email ?? "";
  const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string };
  const name = meta.full_name ?? meta.name ?? email;
  // A dashboard login with no event: on its own it opens nobody's event.
  const ensureDashboardLogin = async () => {
    if (admin) return;
    const { error } = await client.from("admins").insert({ id: userId, email, name, role: "client", event_id: null });
    if (error) throw new Error(SAVE_FAILED);
  };

  if (role === "company") {
    if (on) await ensureDashboardLogin();
    const { error } = await client.auth.admin.updateUserById(userId, { user_metadata: { ...meta, signup_role: on ? "business_owner" : null } });
    if (error) throw new Error(SAVE_FAILED);
    return;
  }

  if (role === "vendor") {
    const { data: vendor, error: vendorError } = await client.from("business_accounts").select("id").eq("id", userId).maybeSingle<{ id: string }>();
    if (vendorError) throw new Error(SAVE_FAILED);
    if (!vendor) {
      if (!on) return;
      const { error } = await client.from("business_accounts").insert({ id: userId, email, name });
      if (error) throw new Error(SAVE_FAILED);
      return;
    }
    const { error } = await client.rpc("set_vendor_removed", { p_account: userId, p_removed: !on });
    if (error) {
      console.error("set_vendor_removed failed:", error.message);
      throw new Error(SAVE_FAILED);
    }
    return;
  }

  const area = role === "event_admin" ? "event" : "business";
  if (!on) return removePlatformStaff(userId, area);
  await ensureDashboardLogin();
  const { error } = await client
    .from("platform_staff")
    .upsert({ admin_id: userId, area, granted_by: grantedBy }, { onConflict: "admin_id,area", ignoreDuplicates: true });
  if (error) throw new Error(SAVE_FAILED);
}
