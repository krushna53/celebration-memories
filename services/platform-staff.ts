import "server-only";

import { redirect } from "next/navigation";

import { accountTypes, isStaffArea, staffPaths, type StaffArea } from "@/lib/platform-staff";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { getCurrentAdmin, type CurrentAdmin } from "@/services/admin-auth";
import { inviteWithSupabaseEmail } from "@/services/admin-team";

/** The areas someone looks after. Fails closed: an error means no access. */
export async function getStaffAreas(adminId: string): Promise<StaffArea[]> {
  const { data, error } = await supabaseAdmin().from("platform_staff").select("area").eq("admin_id", adminId);
  if (error) {
    console.error("Failed to load platform staff areas:", error.message);
    return [];
  }
  return (data as { area: string }[]).map((row) => row.area).filter(isStaffArea);
}

/** Where a staff member with no event of their own starts; null for everyone else. */
export async function staffHomeFor(admin: CurrentAdmin): Promise<string | null> {
  if (admin.role === "owner" || admin.memberships.length > 0) return null;
  return staffPaths(await getStaffAreas(admin.id))[0] ?? null;
}

/** Page guard: the owner, or staff of this area. Anyone else goes back to their own dashboard. */
export async function requireStaffPage(area: StaffArea): Promise<CurrentAdmin> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  if (admin.role !== "owner" && !(await getStaffAreas(admin.id)).includes(area)) redirect("/admin");
  return admin;
}

export interface PlatformAccount {
  id: string;
  email: string;
  name: string | null;
  /** business: "company" (Event Mailer sign-up) and/or "vendor" (Marketplace). event: "host" or "no_event". */
  kinds: string[];
  /** Marketplace listing names (business) or event names (event). */
  labels: string[];
  createdAt: string;
  lastSignInAt: string | null;
}

const PAGE_SIZE = 1000;

/** Runs as the signed-in user: the database checks for itself that they're the owner or staff of this area. */
export async function listPlatformAccounts(area: StaffArea): Promise<PlatformAccount[]> {
  const client = await supabaseServer();
  const rows: PlatformAccount[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await client.rpc("list_platform_accounts", {
      p_area: area,
      page_offset: offset,
      page_size: PAGE_SIZE,
    });
    if (error) throw new Error(`Failed to load accounts: ${error.message}`);
    const page = (data ?? []) as {
      id: string; email: string | null; name: string | null; kinds: string[]; labels: string[];
      created_at: string; last_sign_in_at: string | null;
    }[];
    rows.push(...page.map((row) => ({
      id: row.id, email: row.email ?? "(no email)", name: row.name, kinds: row.kinds, labels: row.labels,
      createdAt: row.created_at, lastSignInAt: row.last_sign_in_at,
    })));
    if (page.length < PAGE_SIZE) return rows;
  }
}

export interface PlatformStaffMember {
  id: string;
  email: string;
  name: string | null;
  areas: StaffArea[];
}

/** Everyone the owner has appointed. Callers check for the owner first. */
export async function listPlatformStaff(): Promise<PlatformStaffMember[]> {
  const { data, error } = await supabaseAdmin()
    .from("platform_staff")
    .select("area, admins(id, email, name)")
    .order("created_at", { ascending: true })
    .returns<{ area: string; admins: { id: string; email: string; name: string | null } | null }[]>();
  if (error) throw new Error(`Failed to load platform admins: ${error.message}`);
  const people = new Map<string, PlatformStaffMember>();
  for (const { area, admins } of data ?? []) {
    if (!admins || !isStaffArea(area)) continue;
    const person = people.get(admins.id) ?? { ...admins, areas: [] };
    person.areas.push(area);
    people.set(admins.id, person);
  }
  return [...people.values()];
}

export interface AccountDirectory {
  /** e.g. ["Business account", "Event host"]; empty when none applies. */
  typesFor: (id: string, role: string | null) => string[];
  /** Names of the events this account hosts. */
  eventsFor: (id: string) => string[];
}

/** What every login is, for the owner's Members and Login Activity pages. The lists refuse anyone but the owner. */
export async function loadAccountDirectory(): Promise<AccountDirectory> {
  const [business, event, staff] = await Promise.all([listPlatformAccounts("business"), listPlatformAccounts("event"), listPlatformStaff()]);
  const businessIds = new Set(business.map((a) => a.id));
  const events = new Map(event.map((a) => [a.id, a.labels]));
  const areas = new Map(staff.map((s) => [s.id, s.areas]));
  return {
    typesFor: (id, role) => accountTypes({ role, areas: areas.get(id) ?? [], business: businessIds.has(id), event: events.has(id) }),
    eventsFor: (id) => events.get(id) ?? [],
  };
}

export interface AddPlatformStaffInput {
  name: string;
  email: string;
  areas: StaffArea[];
  /** The owner's id. */
  grantedBy: string;
}

/**
 * Makes someone staff of one or more areas. An existing dashboard login keeps
 * its password and events; anyone else gets an email to set a password.
 */
export async function addPlatformStaff({ name, email, areas, grantedBy }: AddPlatformStaffInput): Promise<{ invited: boolean }> {
  const client = supabaseAdmin();
  const { data: existing, error: lookupError } = await client
    .from("admins")
    .select("id, role")
    .ilike("email", email.replace(/[\\%_]/g, "\\$&"))
    .maybeSingle<{ id: string; role: string }>();
  if (lookupError) throw new Error("Couldn't check that email. Please try again.");
  if (existing?.role === "owner") throw new Error("That's a platform owner account. It already sees everything.");

  let adminId = existing?.id;
  if (!adminId) {
    const { user, existingLogin } = await inviteWithSupabaseEmail(email, name);
    const { error } = await client.from("admins").insert({ id: user.id, email, name, role: "client", event_id: null });
    if (error) {
      if (!existingLogin) await client.auth.admin.deleteUser(user.id).catch(() => {});
      throw new Error("Couldn't create their dashboard login. Please try again.");
    }
    adminId = user.id;
  }

  const { error } = await client.from("platform_staff").upsert(
    areas.map((area) => ({ admin_id: adminId, area, granted_by: grantedBy })),
    { onConflict: "admin_id,area", ignoreDuplicates: true },
  );
  if (error) throw new Error("Couldn't save the role. Please try again.");
  return { invited: !existing };
}

/** Takes one area away. Their login and any events of their own stay. */
export async function removePlatformStaff(adminId: string, area: StaffArea): Promise<void> {
  const { error } = await supabaseAdmin().from("platform_staff").delete().eq("admin_id", adminId).eq("area", area);
  if (error) throw new Error("Couldn't remove the role. Please try again.");
}
