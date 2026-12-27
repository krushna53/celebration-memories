"use server";

import { revalidatePath } from "next/cache";

import { MailerError } from "@/features/mailer/repository/types";
import { requireOwner } from "@/services/admin-auth";
import { findMailerAccount } from "@/services/mailer/plan-admin";
import { setPlan } from "@/services/mailer/plan-usage";

type Result = { success: true } | { success: false; error: string };

/** Owner only: puts a company (by its account email) on a Mailer plan. */
export async function setMailerPlanAction(email: string, plan: string): Promise<Result> {
  try {
    const owner = await requireOwner();
    if (typeof email !== "string" || !email.trim()) return { success: false, error: "Enter the company's account email." };
    const tenantId = await findMailerAccount(email);
    if (!tenantId) return { success: false, error: "No host account uses that email." };
    await setPlan(tenantId, plan, owner.id);
    revalidatePath("/admin/mailer-plans");
    return { success: true };
  } catch (err) {
    if (err instanceof MailerError) return { success: false, error: err.message };
    console.error("[mailer] couldn't set a plan", { name: (err as Error)?.name });
    return { success: false, error: "Couldn't save the plan. Please try again." };
  }
}
