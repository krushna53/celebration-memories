import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Whether a signed-in user can connect the Event Mailer's Claude connector:
 * only an owner or client admin has a Mailer (its tenant is their admin id).
 * Used by the OAuth consent page and its Allow action; app/api/mcp checks
 * the same rule again on every call.
 */
export async function isMailerAdmin(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().from("admins").select("role").eq("id", userId).maybeSingle<{ role: string }>();
  return !error && (data?.role === "owner" || data?.role === "client");
}
