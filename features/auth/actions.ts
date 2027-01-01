"use server";
import { dashboardLinksForRole, type DashboardLink } from "@/lib/dashboard-links";

import { getCurrentAdmin } from "@/services/admin-auth";
import { getCurrentBusinessAccount } from "@/services/business-auth";
import { getCurrentFormOwner } from "@/services/custom-forms";
import { hasGuidedWedding } from "@/features/weddings/guided-store";
import { WEDDING_ACCOUNT_PATH } from "@/lib/auth-redirect";
import { supabaseServer } from "@/lib/supabase/server";
import { BUSINESS_HOME_PATH, EVENT_OWNER_HOME_PATH, signupRoleOf } from "@/lib/signup-role";
import { staffHomeFor } from "@/services/platform-staff";
import { currentSignupRole, ensureBusinessOwnerAccess } from "@/services/signup-role";

/**
 * Backing logic for the unified login page (app/login/page.tsx,
 * features/auth/unified-login-form.tsx) — this app has three separate
 * account tables sharing one Supabase Auth project (admins,
 * business_accounts, form_owners), each with its own dashboard. A
 * single email can, in principle, have a row in more than one of
 * them, so after a successful sign-in we resolve *where to send them*
 * by a fixed priority — admin (the broadest access level) first,
 * then business, then forms (the narrowest), then a couple's saved wedding — rather than showing a
 * "which dashboard?" picker. This mirrors the reasoning already used
 * for role precedence elsewhere in the app (e.g. an owner-role admin
 * always outranks client/organizer).
 */
export type LoginDestination =
  | { kind: "admin"; path: string; menuItems: DashboardLink[] }
  | { kind: "business"; path: string }
  | { kind: "forms"; path: string }
  | { kind: "account"; path: string }
  | { kind: "none" };

export async function resolveLoginDestinationAction(): Promise<LoginDestination> {
  const admin = await getCurrentAdmin();
  if (admin) {
    // An event/business admin with no event of their own goes straight to their account list.
    const staffHome = await staffHomeFor(admin);
    if (staffHome) return { kind: "admin", path: staffHome, menuItems: [] };
    // A Business Owner (sign-up Role, lib/signup-role.ts) lands on the Event Mailer dashboard.
    const isCompany = admin.role === "client" && (await currentSignupRole()) === "business_owner";
    // A vendor whose dashboard login has nothing in it (e.g. an admin role since taken away) goes to the vendor dashboard.
    if (admin.role === "client" && !isCompany && admin.memberships.length === 0 && (await getCurrentBusinessAccount())) return { kind: "business", path: "/business/dashboard" };
    const path = isCompany ? BUSINESS_HOME_PATH : "/admin?from=login";
    return { kind: "admin", path, menuItems: dashboardLinksForRole(admin.role) };
  }

  // A Business Owner whose dashboard wasn't set up at sign-up (e.g. the confirmation
  // link was opened in another browser) gets it now, then goes straight to it.
  const supabase = await supabaseServer();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();
  const role = authUser ? signupRoleOf(authUser.user_metadata) : null;
  if (authUser && role === "business_owner" && (await ensureBusinessOwnerAccess(authUser))) {
    const created = await getCurrentAdmin();
    if (created) return { kind: "admin", path: BUSINESS_HOME_PATH, menuItems: dashboardLinksForRole(created.role) };
  }

  const business = await getCurrentBusinessAccount();
  if (business) return { kind: "business", path: "/business/dashboard" };

  const formOwner = await getCurrentFormOwner();
  if (formOwner) return { kind: "forms", path: "/forms/dashboard" };

  if (authUser) {
    // A couple with a saved wedding goes back to it; an Event Owner who hasn't created their event yet continues in the event wizard.
    if (await hasGuidedWedding().catch(() => false)) return { kind: "account", path: WEDDING_ACCOUNT_PATH };
    return { kind: "account", path: role === "event_owner" ? EVENT_OWNER_HOME_PATH : "/account/billing" };
  }
  return { kind: "none" };
}

/**
 * Read-only check for "is anyone signed in at all under this shared
 * Supabase Auth project" — regardless of whether they have a row in
 * any of the three product tables (admins/business_accounts/
 * form_owners). getCurrentAdmin()/getCurrentBusinessAccount()/
 * getCurrentFormOwner() all collapse "no session" and "session, but no
 * row in my table" into the same `null` — usually fine, but a couple
 * of places need to tell those two apart: most notably the wizard's
 * account step (app/start/[token]/account/page.tsx), which offers to
 * add a client role to an already-signed-in Marketplace vendor or
 * Build RSVP / Form account instead of running them through
 * AccountForm's signUp() (which fails as "already registered" — same
 * email, same shared Auth project).
 */
export async function getCurrentSupabaseUser(): Promise<{ id: string; email: string | null; name: string | null } | null> {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const meta = user.user_metadata as { full_name?: string; name?: string } | null;
  return { id: user.id, email: user.email ?? null, name: meta?.full_name ?? meta?.name ?? null };
}
