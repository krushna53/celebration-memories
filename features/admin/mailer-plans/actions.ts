"use server";

import { revalidatePath } from "next/cache";

import { MailerError } from "@/features/mailer/repository/types";
import { isValidEmail, normalizeEmail } from "@/lib/mailer/email";
import { requireOwner } from "@/services/admin-auth";
import { findMailerAccount } from "@/services/mailer/plan-admin";
import { stopAutopay } from "@/services/mailer/plan-autopay";
import { setPlan } from "@/services/mailer/plan-usage";
import { setSharedPause, unblockAddress } from "@/services/mailer/shared-health";

type Result = { success: true } | { success: false; error: string };

/** Owner only: pauses or resumes a company's EveryMoment sending. */
export async function setSharedPauseAction(email: string, paused: boolean): Promise<Result> {
  try {
    await requireOwner();
    const tenantId = typeof email === "string" ? await findMailerAccount(email) : null;
    if (!tenantId) return { success: false, error: "No host account uses that email." };
    await setSharedPause(tenantId, paused === true);
    revalidatePath("/admin/mailer-plans");
    return { success: true };
  } catch (err) {
    console.error("[mailer] couldn't pause or resume a company", { name: (err as Error)?.name });
    return { success: false, error: "Couldn't change that. Please try again." };
  }
}

/** Owner only: lets EveryMoment sending try a blocked address again. */
export async function unblockAddressAction(email: string): Promise<Result> {
  try {
    await requireOwner();
    if (typeof email !== "string" || !isValidEmail(normalizeEmail(email))) return { success: false, error: "Enter a valid email address." };
    if (!(await unblockAddress(email))) return { success: false, error: "That address isn't blocked." };
    return { success: true };
  } catch (err) {
    console.error("[mailer] couldn't unblock an address", { name: (err as Error)?.name });
    return { success: false, error: "Couldn't unblock it. Please try again." };
  }
}

/** Owner only: puts a company (by its account email) on a Mailer plan. */
export async function setMailerPlanAction(email: string, plan: string): Promise<Result> {
  try {
    const owner = await requireOwner();
    if (typeof email !== "string" || !email.trim()) return { success: false, error: "Enter the company's account email." };
    const tenantId = await findMailerAccount(email);
    if (!tenantId) return { success: false, error: "No host account uses that email." };
    await setPlan(tenantId, plan, owner.id);
    // Otherwise the company would go on paying for the plan it had. A plan from here has no end date.
    await stopAutopay(tenantId);
    revalidatePath("/admin/mailer-plans");
    return { success: true };
  } catch (err) {
    if (err instanceof MailerError) return { success: false, error: err.message };
    console.error("[mailer] couldn't set a plan", { name: (err as Error)?.name });
    return { success: false, error: "Couldn't save the plan. Please try again." };
  }
}
