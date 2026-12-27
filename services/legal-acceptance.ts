import "server-only";

import type { User } from "@supabase/supabase-js";

import { hasAcceptedLatest, LEGAL_VERSION, legalAcceptances, type LegalAcceptance } from "@/lib/legal";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

type LegalUser = Pick<User, "id" | "created_at" | "app_metadata" | "user_metadata">;

/**
 * Saves who agreed to which version of the terms, and when (lib/legal.ts).
 * `via` null only copies what the sign-up form sent to where the person
 * can't change it. Agreeing twice to one version keeps the first date.
 */
export async function saveLegalAcceptance(user: LegalUser, via: LegalAcceptance["via"] | null): Promise<boolean> {
  const list = legalAcceptances(user);
  if (via && !hasAcceptedLatest(user)) list.push({ version: LEGAL_VERSION, at: new Date().toISOString(), via });
  const saved = user.app_metadata?.legal_acceptances;
  if (list.length === (Array.isArray(saved) ? saved.length : 0)) return true;
  const { error } = await supabaseAdmin().auth.admin.updateUserById(user.id, { app_metadata: { legal_acceptances: list } });
  if (error) console.error("legal acceptance: couldn't save it:", error.message);
  return !error;
}

/** The signed-in login, with what it agreed to. */
export async function currentLegalUser(): Promise<LegalUser | null> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  return data.user;
}
