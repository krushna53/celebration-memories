"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isAssignableRole } from "@/lib/people";
import { requireOwner } from "@/services/admin-auth";
import { setPersonRole } from "@/services/people";

export type SetRoleResult = { success: true } | { success: false; error: string };

/** Owner only: gives or takes away one role. */
export async function setPersonRoleAction(userId: string, role: string, on: boolean): Promise<SetRoleResult> {
  try {
    const owner = await requireOwner();
    if (!z.string().uuid().safeParse(userId).success || !isAssignableRole(role) || typeof on !== "boolean") {
      return { success: false, error: "That role doesn't exist." };
    }
    await setPersonRole(userId, role, on, owner.id);
    for (const path of ["/admin/people", "/admin/platform-admins", "/admin/companies", "/admin/event-accounts", "/discover"]) revalidatePath(path);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Couldn't save the role. Please try again." };
  }
}
