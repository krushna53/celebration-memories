"use server";

import { getCurrentAdmin } from "@/services/admin-auth";
import type { MailerCallResult } from "@/features/mailer/repository/server-repository";
import { handleMailerCall } from "@/services/mailer/live-call";
import { getMailerEntitlement } from "@/services/mailer/subscription";
import type { MailerEntitlement } from "@/lib/mailer/plans";

/**
 * Live-mode Event Mailer (NEXT_PUBLIC_MAILER_MODE=live). The company is
 * always the signed-in host account itself (admins.id — the same rule as
 * Email Configuration and /admin/branding), never an id from the browser.
 */
export async function mailerCallAction(method: string, args: unknown[]): Promise<MailerCallResult> {
  const admin = await getCurrentAdmin();
  if (!admin) return { success: false, error: "Please sign in again." };
  if (admin.role !== "client" && admin.role !== "owner") return { success: false, error: "Only the company's admin account can use the Mailer." };
  return handleMailerCall(admin.id, method, args, { email: admin.email });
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
