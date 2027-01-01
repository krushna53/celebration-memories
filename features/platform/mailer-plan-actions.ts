"use server";

import { mailerAllowed } from "@/services/mailer/access";
import type { MailerPlanId } from "@/lib/mailer/plans";
import { getCurrentAdmin } from "@/services/admin-auth";
import { planOf } from "@/services/mailer/plan-usage";

/**
 * The signed-in account's own Mailer plan, for the wording of the public plan
 * buttons. Null when it can't be told (not signed in, a team member who can't
 * buy a plan, or the Mailer's store is unavailable).
 */
export async function myMailerPlanAction(): Promise<MailerPlanId | null> {
  try {
    const admin = await getCurrentAdmin();
    if (!admin || !(await mailerAllowed(admin))) return null;
    return (await planOf(admin.id)).id;
  } catch {
    return null;
  }
}
