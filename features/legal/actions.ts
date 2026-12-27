"use server";

import { LEGAL_VERSION } from "@/lib/legal";
import { currentLegalUser, saveLegalAcceptance } from "@/services/legal-acceptance";

/** The signed-in person agrees to the version they were shown. */
export async function acceptTermsAction(version: string, via: "mailer" | "google-signin" = "mailer"): Promise<{ success: true } | { success: false; error: string }> {
  if (version !== LEGAL_VERSION) return { success: false, error: "The terms have just changed. Refresh the page to see the latest version." };
  const user = await currentLegalUser();
  if (!user) return { success: false, error: "Please sign in again." };
  if (!(await saveLegalAcceptance(user, via === "google-signin" ? via : "mailer"))) return { success: false, error: "Couldn't save your answer. Please try again." };
  return { success: true };
}
