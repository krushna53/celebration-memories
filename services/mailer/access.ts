import "server-only";

import { canUseMailer } from "@/lib/mailer/access";
import { signupRoleOf } from "@/lib/signup-role";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Whether this login may use the Event Mailer (lib/mailer/access.ts). Throws when it can't be checked. */
export async function mailerAllowed(account: { id: string; role: string }): Promise<boolean> {
  if (account.role !== "client") return canUseMailer(account.role, null);
  const { data, error } = await supabaseAdmin().auth.admin.getUserById(account.id);
  if (error || !data.user) throw new Error("Couldn't check Event Mailer access.");
  return canUseMailer(account.role, signupRoleOf(data.user.user_metadata));
}

/** The same for a Mailer tenant (an admins id): whether its automatic emails and plan reminders may go out. */
export async function mailerTenantAllowed(tenantId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().from("admins").select("id, role").eq("id", tenantId).maybeSingle<{ id: string; role: string }>();
  if (error) throw new Error("Couldn't check Event Mailer access.");
  return data ? mailerAllowed(data) : false;
}
