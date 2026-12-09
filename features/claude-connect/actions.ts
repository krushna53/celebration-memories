"use server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { approveLogin, normalizeLoginCode } from "@/services/claude-sessions";

/** Approve a Claude "everymoment login" code for the signed-in EveryMoment user. */
export async function approveClaudeLoginAction(rawCode: string): Promise<{ success: true } | { success: false; error: string }> {
  const admin = await getCurrentAdmin();
  if (!admin || (admin.role !== "owner" && admin.role !== "client")) {
    return { success: false, error: "Please sign in with your EveryMoment account first." };
  }
  const code = normalizeLoginCode(rawCode);
  if (!code) return { success: false, error: "That code doesn't look right. Check it matches the one Claude showed you." };
  return approveLogin(code, { userId: admin.id, displayName: admin.name ?? admin.email });
}
