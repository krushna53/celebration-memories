"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isStaffArea } from "@/lib/platform-staff";
import { requireOwner } from "@/services/admin-auth";
import { addPlatformStaff, removePlatformStaff } from "@/services/platform-staff";

const addSchema = z.object({
  name: z.string().trim().min(1, "Please enter a name.").max(120),
  email: z.string().trim().toLowerCase().email("Please enter a valid email."),
  areas: z.array(z.enum(["event", "business"])).min(1, "Choose at least one role."),
});

export type AddStaffResult = { success: true; data: { invited: boolean } } | { success: false; error: string };
export type RemoveStaffResult = { success: true } | { success: false; error: string };

/** Owner only: appoints an event and/or business admin. */
export async function addPlatformStaffAction(input: { name: string; email: string; areas: string[] }): Promise<AddStaffResult> {
  try {
    const owner = await requireOwner();
    const parsed = addSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
    const data = await addPlatformStaff({ ...parsed.data, grantedBy: owner.id });
    revalidatePath("/admin/platform-admins");
    return { success: true, data };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Couldn't add them. Please try again." };
  }
}

/** Owner only: takes one role away. It stops working on their next page load. */
export async function removePlatformStaffAction(adminId: string, area: string): Promise<RemoveStaffResult> {
  try {
    await requireOwner();
    if (!z.string().uuid().safeParse(adminId).success || !isStaffArea(area)) return { success: false, error: "That role doesn't exist." };
    await removePlatformStaff(adminId, area);
    revalidatePath("/admin/platform-admins");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Couldn't remove the role. Please try again." };
  }
}
