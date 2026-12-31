import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { SITE_URL } from "@/lib/constants";
import type { AdminRole } from "@/services/admin-auth";

/**
 * Total admins allowed on one event, INCLUDING the original client
 * (i.e. the client who already has a login can invite up to 3 more
 * people — a family member helping plan, say). Deliberately small and
 * for existing events. A paid Studio event gets 11 total members, a
 * Corporate Event 21 (registration desk staff, the client's HR team…).
 */
export const TEAM_MEMBER_CAP = 4;

export async function getTeamMemberCap(eventId: string): Promise<number> {
  const { data, error } = await supabaseAdmin().from("plan_orders")
    .select("plan").eq("event_id", eventId).eq("status", "paid")
    .eq("environment", "production").gt("access_until", new Date().toISOString()).maybeSingle();
  if (error) throw new Error("Could not check the event’s team allowance.");
  if (data?.plan === "corporate") return 21;
  return data?.plan === "studio" ? 11 : TEAM_MEMBER_CAP;
}

/**
 * What a new team member may do on this event: "client" is full host
 * access; "reviewer" can only view RSVPs and approve/reject memories
 * (lib/admin-roles.ts's REVIEWER_ALLOWED_PATHS). Both are membership roles.
 */
export type TeamRole = "client" | "reviewer";

/** Never trust a role string from the browser — anything unexpected is full access's narrower sibling, not wider. */
export function parseTeamRole(value: unknown): TeamRole {
  return value === "client" ? "client" : "reviewer";
}

export interface TeamMember {
  id: string;
  name: string | null;
  email: string;
  role: AdminRole;
  createdAt: string;
}

interface AdminRow {
  id: string;
  name: string | null;
  email: string;
  role: AdminRole;
  created_at: string;
}

/**
 * Everyone who can manage one event, oldest first — this IS "the team".
 * Members come from admin_event_memberships (a person can be on several
 * events' teams), plus the platform owner if this is their own primary
 * event (the owner never needs a membership row).
 */
export async function getTeamMembers(eventId: string): Promise<TeamMember[]> {
  const client = supabaseAdmin();
  const [{ data: members, error }, { data: owners, error: ownerError }] = await Promise.all([
    client
      .from("admin_event_memberships")
      .select("role, created_at, admins(id, name, email)")
      .eq("event_id", eventId)
      .order("created_at", { ascending: true }),
    client.from("admins").select("id, name, email, role, created_at").eq("event_id", eventId).eq("role", "owner"),
  ]);

  if (error) throw new Error(`Failed to load team members: ${error.message}`);
  if (ownerError) throw new Error(`Failed to load team members: ${ownerError.message}`);

  const team: TeamMember[] = (owners as AdminRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
  }));
  for (const row of members as unknown as { role: AdminRole; created_at: string; admins: { id: string; name: string | null; email: string } | null }[]) {
    if (!row.admins) continue;
    team.push({ id: row.admins.id, name: row.admins.name, email: row.admins.email, role: row.role, createdAt: row.created_at });
  }
  return team.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export interface EventLogin {
  email: string;
  /** This is the person's primary event (admins.event_id) — shown as the event's owner on /admin/events. */
  isOwner: boolean;
}

/**
 * Client logins per event for the owner's /admin/events table, keyed by
 * event id: each event's owner(s) first — accounts whose primary event
 * it is (`owners`, from listAdmins' resolvedEventId) — then everyone
 * else on its team with full (client) access.
 */
export async function getClientLoginsByEvent(
  owners: { id: string; email: string; eventId: string }[],
): Promise<Map<string, EventLogin[]>> {
  const { data, error } = await supabaseAdmin()
    .from("admin_event_memberships")
    .select("event_id, admin_id, admins(email, role)")
    .eq("role", "client")
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load event logins: ${error.message}`);

  const byEvent = new Map<string, EventLogin[]>();
  for (const owner of owners) {
    byEvent.set(owner.eventId, [...(byEvent.get(owner.eventId) ?? []), { email: owner.email, isOwner: true }]);
  }
  const ownerEventById = new Map(owners.map((o) => [o.id, o.eventId]));
  for (const row of data as unknown as { event_id: string; admin_id: string; admins: { email: string; role: AdminRole } | null }[]) {
    if (!row.admins || row.admins.role === "owner" || ownerEventById.get(row.admin_id) === row.event_id) continue;
    byEvent.set(row.event_id, [...(byEvent.get(row.event_id) ?? []), { email: row.admins.email, isOwner: false }]);
  }
  return byEvent;
}

/**
 * Puts each event's customer owner (events.owner_user_id) first in its
 * login list. That account may be a platform owner or have no admins row
 * at all, so getClientLoginsByEvent alone never shows it.
 */
export async function addEventOwners(
  events: { id: string; ownerUserId: string | null }[],
  admins: { id: string; email: string }[],
  byEvent: Map<string, EventLogin[]>,
): Promise<void> {
  const emails = new Map(admins.map((a) => [a.id, a.email]));
  const missing = [...new Set(events.flatMap((e) => (e.ownerUserId && !emails.has(e.ownerUserId) ? [e.ownerUserId] : [])))];
  await Promise.all(
    missing.map(async (id) => {
      const { data } = await supabaseAdmin().auth.admin.getUserById(id);
      if (data.user?.email) emails.set(id, data.user.email);
    }),
  );
  for (const event of events) {
    const email = event.ownerUserId ? emails.get(event.ownerUserId) : undefined;
    if (!email) continue;
    const others = (byEvent.get(event.id) ?? []).filter((login) => login.email.toLowerCase() !== email.toLowerCase());
    byEvent.set(event.id, [{ email, isOwner: true }, ...others.map((login) => ({ ...login, isOwner: false }))]);
  }
}

async function countMembers(eventId: string): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("admin_event_memberships")
    .select("admin_id", { count: "exact", head: true })
    .eq("event_id", eventId);
  if (error) throw new Error(`Failed to check team size: ${error.message}`);
  return count ?? 0;
}

/**
 * Checks there's room on this event's team and works out who `email` is:
 * an existing dashboard account (returned, so they're simply given access
 * to this event too — their other events and password are untouched), or
 * nobody yet (null, so a new account is created).
 */
async function checkRoomAndExisting(
  eventId: string,
  email: string,
  canAddExistingAccounts: boolean,
  /** Platform owner promoting an existing full-access member to event owner. */
  promoteToEventOwner: boolean,
): Promise<{ id: string; alreadyMember: boolean } | null> {
  const roomCheck = async () => {
    const cap = await getTeamMemberCap(eventId);
    if ((await countMembers(eventId)) >= cap) {
      throw new Error(`This event already has ${cap} team members — remove one before adding another.`);
    }
  };

  const { data: existing, error: existingError } = await supabaseAdmin()
    .from("admins")
    .select("id, role")
    .ilike("email", email.trim().replace(/[\\%_]/g, "\\$&"))
    .maybeSingle<{ id: string; role: AdminRole }>();

  if (existingError) throw new Error(`Failed to check existing accounts: ${existingError.message}`);
  if (!existing) {
    await roomCheck();
    return null;
  }
  if (existing.role === "owner") {
    throw new Error("That's the site owner's account — it already has access to every event.");
  }

  const { data: membership } = await supabaseAdmin()
    .from("admin_event_memberships")
    .select("role")
    .eq("admin_id", existing.id)
    .eq("event_id", eventId)
    .maybeSingle<{ role: AdminRole }>();
  if (membership) {
    // Already on the team — the platform owner can still promote a full-access member to event owner.
    if (promoteToEventOwner && membership.role === "client") {
      return { id: existing.id, alreadyMember: true };
    }
    throw new Error("This person is already on this event’s team.");
  }
  await roomCheck();
  if (!canAddExistingAccounts) {
    throw new Error(
      "This person already uses EveryMoment for another event. Only the EveryMoment team can add them to yours — please contact us and we'll do it.",
    );
  }
  return { id: existing.id, alreadyMember: false };
}

/**
 * Gives an existing dashboard account access to one more event, as its
 * host (skipped when `alreadyMember`). `makeEventOwner` also makes this
 * their primary event (admins.event_id) — the one /admin/events lists
 * them as owner of and the one they land on after signing in.
 * Any event admin may link an existing account (canAddExistingAccounts);
 * `makeEventOwner` is platform-owner only (canMakeEventOwner).
 */
async function addMembership(
  { id: adminId, alreadyMember }: { id: string; alreadyMember: boolean },
  eventId: string,
  makeEventOwner: boolean,
  role: TeamRole = "client",
): Promise<void> {
  const client = supabaseAdmin();
  if (!alreadyMember) {
    const { error } = await client
      .from("admin_event_memberships")
      .insert({ admin_id: adminId, event_id: eventId, role });
    if (error) throw new Error(`Failed to grant dashboard access: ${error.message}`);
  }
  if (makeEventOwner) {
    const { error: ownerError } = await client.from("admins").update({ event_id: eventId }).eq("id", adminId);
    if (ownerError) throw new Error(`Couldn't make them the event owner: ${ownerError.message}`);
    return;
  }
  // Someone with no primary event yet (e.g. their only event was deleted) gets this one.
  await client.from("admins").update({ event_id: eventId }).eq("id", adminId).is("event_id", null);
}

/**
 * The admins row (+ membership) for a brand-new login. Full access sets
 * admins.event_id, which the mirror trigger turns into a "client"
 * membership and makes them the event's owner. A reviewer gets no primary
 * event (so they're never listed as its owner) and only a "reviewer"
 * membership — never a moment of full access.
 */
async function insertNewMember(
  id: string,
  email: string,
  name: string,
  eventId: string,
  role: TeamRole,
): Promise<{ error: { message: string } | null }> {
  const client = supabaseAdmin();
  const { error } = await client
    .from("admins")
    .insert({ id, email, name, role: "client", event_id: role === "client" ? eventId : null });
  if (error || role === "client") return { error };
  const { error: membershipError } = await client
    .from("admin_event_memberships")
    .insert({ admin_id: id, event_id: eventId, role });
  if (membershipError) await client.from("admins").delete().eq("id", id);
  return { error: membershipError };
}

/** Recover an existing shared Auth account without changing its credentials. */
async function findExistingAuthUser(email: string, error: { code?: string; message: string }) {
  if (!(["email_exists", "user_already_exists"].includes(error.code ?? "") || /already.*registered|already.*exists/i.test(error.message))) {
    throw new Error(error.message);
  }
  const client = supabaseAdmin();
  for (let page = 1; ; page++) {
    const { data, error: lookupError } = await client.auth.admin.listUsers({ page, perPage: 100 });
    if (lookupError) throw new Error(`Failed to check existing login: ${lookupError.message}`);
    const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
    if (user) return user;
    if (data.users.length < 100) throw new Error("Could not find the existing login. Please try again.");
  }
}

export interface InviteTeamMemberInput {
  eventId: string;
  name: string;
  email: string;
  /**
   * Add someone who already has a dashboard login (for another event) by
   * linking their login to this event. Their password and other events are
   * untouched — they just gain access to this one.
   */
  canAddExistingAccounts?: boolean;
  /** Platform owner only: may also make an existing account's primary event this one (makeEventOwner). Defaults to canAddExistingAccounts for older callers. */
  canMakeEventOwner?: boolean;
  /** Existing accounts only (new ones always get this event as their primary): make this their primary event — see addMembership. Ignored unless canMakeEventOwner. */
  makeEventOwner?: boolean;
  /** Defaults to full access. A reviewer is never made the event owner. */
  role?: TeamRole;
  /**
   * Send the set-password link in our own email (weddings) instead of Supabase's generic one. Returns whether it
   * went; if not, Supabase's email goes instead, so the person is never left without a link.
   */
  sendInvite?: (actionLink: string) => Promise<boolean>;
}

/** Whether the person already had a dashboard login (so they were linked, not invited). */
export interface AddTeamMemberOutcome {
  existingAccount: boolean;
}

/**
 * Sends a Supabase Auth invite email — the family member clicks the
 * link, lands on /admin/set-password (a fresh page this feature adds,
 * since nothing in the app previously needed a "consume an invite/
 * recovery link and set a password" flow), and sets their own
 * password from there. The `admins` row is inserted immediately, not
 * deferred to email confirmation like the owner's existing
 * /admin/register flow (that one waits for a Postgres trigger on
 * email confirmation) — inviteUserByEmail creates the auth.users row
 * right away, so there's no need to replicate that trigger here.
 */
export async function inviteTeamMemberByEmail({
  eventId,
  name,
  email,
  canAddExistingAccounts = false,
  canMakeEventOwner = canAddExistingAccounts,
  makeEventOwner = false,
  role = "client",
  sendInvite,
}: InviteTeamMemberInput): Promise<AddTeamMemberOutcome> {
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Please enter a name.");
  if (!trimmedEmail) throw new Error("Please enter an email.");

  const promote = canMakeEventOwner && makeEventOwner && role === "client";
  const existingAdmin = await checkRoomAndExisting(eventId, trimmedEmail, canAddExistingAccounts, promote);
  if (existingAdmin) {
    // Already has a dashboard login (maybe for another event) — just add this event to it.
    await addMembership(existingAdmin, eventId, promote, role);
    return { existingAccount: true };
  }

  const client = supabaseAdmin();
  const { user, existingLogin } = sendInvite
    ? await inviteWithOwnEmail(trimmedEmail, trimmedName, sendInvite)
    : await inviteWithSupabaseEmail(trimmedEmail, trimmedName);

  const { error: insertError } = await insertNewMember(user.id, trimmedEmail, trimmedName, eventId, role);

  if (insertError) {
    // The auth user was created but the allowlist row wasn't — undo the
    // auth side so this doesn't leave a half-provisioned account that
    // can never actually reach the dashboard.
    if (!existingLogin) await client.auth.admin.deleteUser(user.id).catch(() => {});
    throw new Error(`Failed to grant dashboard access: ${insertError.message}`);
  }
  return { existingAccount: false };
}

const setPasswordUrl = `${SITE_URL}/admin/set-password`;

/**
 * Supabase's own invite email; someone who already has a login (but no dashboard account yet) gets its
 * password-reset email instead, which signs them in without changing anything until they choose a password.
 */
export async function inviteWithSupabaseEmail(email: string, name: string) {
  const client = supabaseAdmin();
  const { data, error } = await client.auth.admin.inviteUserByEmail(email, { data: { name }, redirectTo: setPasswordUrl });
  const user = error ? await findExistingAuthUser(email, error) : data.user;
  if (!user) throw new Error("Failed to send the invite email.");
  if (error) {
    const { error: resetError } = await client.auth.resetPasswordForEmail(email, { redirectTo: setPasswordUrl });
    if (resetError) throw new Error(`Failed to send the login email: ${resetError.message}`);
  }
  return { user, existingLogin: !!error };
}

/** The same links, made without Supabase emailing them, then sent in our own email — Supabase's if ours can't go. */
async function inviteWithOwnEmail(email: string, name: string, send: (actionLink: string) => Promise<boolean>) {
  const client = supabaseAdmin();
  const invited = await client.auth.admin.generateLink({ type: "invite", email, options: { data: { name }, redirectTo: setPasswordUrl } });
  const existingLogin = !!invited.error;
  const user = invited.error ? await findExistingAuthUser(email, invited.error) : invited.data.user;
  if (!user) throw new Error("Failed to create the invite.");
  const link = invited.error
    ? await client.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: setPasswordUrl } })
    : invited;
  if (link.error) {
    if (!existingLogin) await client.auth.admin.deleteUser(user.id).catch(() => {});
    throw new Error(`Failed to create the sign-in link: ${link.error.message}`);
  }
  if (!(await send(link.data.properties.action_link))) {
    // A not-yet-confirmed invite can be re-sent by Supabase itself (it makes a fresh link).
    const { error } = existingLogin
      ? await client.auth.resetPasswordForEmail(email, { redirectTo: setPasswordUrl })
      : await client.auth.admin.inviteUserByEmail(email, { data: { name }, redirectTo: setPasswordUrl });
    if (error) {
      if (!existingLogin) await client.auth.admin.deleteUser(user.id).catch(() => {});
      throw new Error(`Failed to send the invite email: ${error.message}`);
    }
  }
  return { user, existingLogin };
}

export interface AddTeamMemberWithPasswordInput {
  eventId: string;
  name: string;
  email: string;
  password: string;
  /** See InviteTeamMemberInput. An existing account's password is never changed. */
  canAddExistingAccounts?: boolean;
  canMakeEventOwner?: boolean;
  makeEventOwner?: boolean;
  role?: TeamRole;
}

/**
 * The other add-a-member path: the client sets the password themselves
 * (rather than the family member setting their own via an emailed
 * link) and shares it with them directly. Creates the account
 * pre-confirmed (email_confirm: true) so it's ready to log in
 * immediately — no email round trip at all.
 */
export async function addTeamMemberWithPassword({
  eventId,
  name,
  email,
  password,
  canAddExistingAccounts = false,
  canMakeEventOwner = canAddExistingAccounts,
  makeEventOwner = false,
  role = "client",
}: AddTeamMemberWithPasswordInput): Promise<AddTeamMemberOutcome> {
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Please enter a name.");
  if (!trimmedEmail) throw new Error("Please enter an email.");
  const promote = canMakeEventOwner && makeEventOwner && role === "client";
  const existingAdmin = await checkRoomAndExisting(eventId, trimmedEmail, canAddExistingAccounts, promote);
  if (existingAdmin) {
    // Already has a dashboard login — add this event to it; their password is left exactly as it was.
    await addMembership(existingAdmin, eventId, promote, role);
    return { existingAccount: true };
  }
  // Only a brand-new account uses the typed password.
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");

  const client = supabaseAdmin();
  const { data, error } = await client.auth.admin.createUser({
    email: trimmedEmail,
    password,
    email_confirm: true,
    user_metadata: { name: trimmedName },
  });

  const user = error ? await findExistingAuthUser(trimmedEmail, error) : data.user;
  if (!user) throw new Error("Failed to create the account.");

  const { error: insertError } = await insertNewMember(user.id, trimmedEmail, trimmedName, eventId, role);

  if (insertError) {
    if (!error) await client.auth.admin.deleteUser(user.id).catch(() => {});
    throw new Error(`Failed to grant dashboard access: ${insertError.message}`);
  }
  return { existingAccount: false };
}

/**
 * Removes one person's access to one event. Their other events (and
 * their login) are untouched; only if this was their last event is the
 * dashboard account itself removed, as before.
 */
export async function removeTeamMember(eventId: string, adminId: string): Promise<void> {
  const client = supabaseAdmin();

  const { data: membership, error: lookupError } = await client
    .from("admin_event_memberships")
    .select("admin_id")
    .eq("admin_id", adminId)
    .eq("event_id", eventId)
    .maybeSingle();

  if (lookupError) throw new Error(`Failed to look up team member: ${lookupError.message}`);
  if (!membership) throw new Error("That team member doesn't belong to this event.");

  if ((await countMembers(eventId)) <= 1) {
    throw new Error("You can't remove the last team member on this event.");
  }

  const { error: deleteError } = await client
    .from("admin_event_memberships")
    .delete()
    .eq("admin_id", adminId)
    .eq("event_id", eventId);
  if (deleteError) throw new Error(`Failed to remove dashboard access: ${deleteError.message}`);

  const { data: remaining } = await client
    .from("admin_event_memberships")
    .select("event_id")
    .eq("admin_id", adminId)
    .order("created_at", { ascending: false })
    .limit(1);
  const next = (remaining as { event_id: string }[] | null)?.[0];

  if (!next) {
    // A platform event/business admin (services/platform-staff.ts) keeps their login: deleting it would take that role too.
    const { data: staff, error: staffError } = await client.from("platform_staff").select("area").eq("admin_id", adminId).limit(1);
    if (staffError || staff.length > 0) {
      await client.from("admins").update({ event_id: null }).eq("id", adminId);
      return;
    }
    const { error } = await client.from("admins").delete().eq("id", adminId).neq("role", "owner");
    if (error) throw new Error(`Failed to remove dashboard access: ${error.message}`);
    return;
  }
  // Their primary event pointer moves to another event they still manage.
  await client.from("admins").update({ event_id: next.event_id }).eq("id", adminId).eq("event_id", eventId);
}
