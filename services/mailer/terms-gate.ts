import "server-only";

import { hasAcceptedLatest } from "@/lib/legal";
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
  if (account.role === "owner" || agreed.has(account.id)) return null;
  const { data, error } = await supabaseAdmin().auth.admin.getUserById(account.id);
  if (error || !data.user) return "Couldn't check your account right now. Please try again.";
  if (!hasAcceptedLatest(data.user)) return AGREE_FIRST;
  agreed.add(account.id);
  return null;
}

/** The signed-in company admin, allowed to use the Mailer — for every Mailer server action. */
export async function mailerAccount(): Promise<{ ok: true; admin: CurrentAdmin } | { ok: false; error: string }> {
  const admin = await getCurrentAdmin();
  if (!admin) return { ok: false, error: "Please sign in again." };
  if (admin.role !== "client" && admin.role !== "owner") return { ok: false, error: "Only the company's admin account can use the Mailer." };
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
