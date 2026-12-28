import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";

export interface MailerAdmin {
  /** Also the Mailer tenant. */
  id: string;
  role: "owner" | "client";
}

/**
 * Whether a signed-in user can connect the Event Mailer's Claude connector:
 * only an owner or client admin has a Mailer (its tenant is their admin id).
 * Used by the OAuth consent page and its Allow action; app/api/mcp checks
 * the same rule again on every call.
 */
export async function mailerAdmin(userId: string): Promise<MailerAdmin | null> {
  const { data, error } = await supabaseAdmin().from("admins").select("id, role").eq("id", userId).maybeSingle<{ id: string; role: string }>();
  return error || !data || (data.role !== "owner" && data.role !== "client") ? null : { id: data.id, role: data.role };
}
