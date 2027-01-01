import "server-only";

import { hasAcceptedLatest } from "@/lib/legal";
import { canUseMailer, MAILER_NOT_ALLOWED } from "@/lib/mailer/access";
import { signupRoleOf } from "@/lib/signup-role";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getCurrentAdmin, type CurrentAdmin } from "@/services/admin-auth";
import { currentLegalUser, saveLegalAcceptance } from "@/services/legal-acceptance";

/**
 * A company must agree to the current terms (lib/legal.ts) before it uses the
 * Event Mailer: its pages, server actions, social connections and the Claude
 * connector all check here. The platform owner is exempt. Automatic emails
 * already switched on keep going out (app/api/cron/mailer-automations).
 */
type Account = Pick<CurrentAdmin, "id" | "role">;

export const AGREE_FIRST = "Open the Event Mailer on EveryMoment and agree to the terms first, then try again.";

// Agreeing can't be undone within a version, so a yes is remembered; a no is checked again every time.
const agreed = new Set<string>();

/** Why this account can't use the Mailer yet, or null when it can. */
export async function mailerTermsProblem(account: Account): Promise<string | null> {
  if (account.role === "owner") return null;
  if (account.role !== "client") return MAILER_NOT_ALLOWED;
  const { data, error } = await supabaseAdmin().auth.admin.getUserById(account.id);
  if (error || !data.user) return "Couldn't check your account right now. Please try again.";
  // Checked every time: the owner can take the company role away (/admin/people).
  if (!canUseMailer(account.role, signupRoleOf(data.user.user_metadata))) return MAILER_NOT_ALLOWED;
  if (agreed.has(account.id)) return null;
  if (!hasAcceptedLatest(data.user)) return AGREE_FIRST;
  agreed.add(account.id);
  return null;
}

/** The signed-in company admin, allowed to use the Mailer — for every Mailer server action. */
export async function mailerAccount(): Promise<{ ok: true; admin: CurrentAdmin } | { ok: false; error: string }> {
  const admin = await getCurrentAdmin();
  if (!admin) return { ok: false, error: "Please sign in again." };
  const error = await mailerTermsProblem(admin);
  return error ? { ok: false, error } : { ok: true, admin };
}

/** Whether a page must show the question (features/legal/accept-terms.tsx) instead of its content. */
export async function mustAgreeFirst(role: CurrentAdmin["role"]): Promise<boolean> {
  if (role === "owner") return false;
  const user = await currentLegalUser();
  if (!user || !hasAcceptedLatest(user)) return true;
  await saveLegalAcceptance(user, null);
  return false;
}
