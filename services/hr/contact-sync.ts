import "server-only";

import { getMailerMode } from "@/lib/mailer/mode";
import { MailerError } from "@/features/mailer/repository/types";
import type { Employee } from "@/lib/hr/employees";
import { upsertEmployeeContactsLive } from "@/services/mailer/live-mailer";

/**
 * HR Employees → Event Mailer contacts, one way, matched by work email
 * (features/mailer/repository/local-storage-repository.ts upsertEmployeeContacts),
 * so birthday and work-anniversary emails keep working without entering
 * people twice. Only active employees are copied; nothing is removed.
 * Live mode only — mock mode keeps contacts in the browser.
 */
export type ContactSyncResult =
  | { status: "synced"; added: number; updated: number }
  | { status: "off" | "mock" }
  | { status: "failed"; error: string };

export async function syncEmployeesToContacts(companyId: string, employees: readonly Employee[], enabled: boolean): Promise<ContactSyncResult> {
  if (!enabled) return { status: "off" };
  if (getMailerMode() !== "live") return { status: "mock" };
  const people = employees
    .filter((e) => e.employmentStatus === "active")
    .map((e) => ({
      firstName: e.firstName,
      lastName: e.lastName,
      email: e.workEmail,
      phone: e.phone,
      department: e.department,
      joiningDate: e.dateOfJoining,
      dateOfBirth: e.dateOfBirth,
    }));
  if (!people.length) return { status: "synced", added: 0, updated: 0 };
  try {
    const r = await upsertEmployeeContactsLive(companyId, people);
    return { status: "synced", ...r };
  } catch (err) {
    return { status: "failed", error: err instanceof MailerError ? err.message : "Couldn't copy them to the Mailer contacts." };
  }
}
