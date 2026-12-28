"use server";

import type { MailerCallResult } from "@/features/mailer/repository/server-repository";
import { handleMailerCall } from "@/services/mailer/live-call";
import { mailerAccount } from "@/services/mailer/terms-gate";

/**
 * Live-mode Event Mailer (NEXT_PUBLIC_MAILER_MODE=live). The company is
 * always the signed-in host account itself (admins.id — the same rule as
 * Email Configuration and /admin/branding), never an id from the browser.
 */
export async function mailerCallAction(method: string, args: unknown[]): Promise<MailerCallResult> {
  const account = await mailerAccount();
  if (!account.ok) return { success: false, error: account.error };
  return handleMailerCall(account.admin.id, method, args, { email: account.admin.email });
}

/**
 * The signed-in company's Event Mailer plan (lib/mailer/plans.ts), for the
 * "renew" banner. null when there's no admin session or billing isn't reachable.
 */
export async function mailerPlanAction(): Promise<MailerEntitlement | null> {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  try {
    return await getMailerEntitlement(admin.id);
  } catch {
    return null;
  }
}
