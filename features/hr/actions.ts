"use server";

import { mailerAccount } from "@/services/mailer/terms-gate";
import { EmployeeInputError, isUuid, type Employee } from "@/lib/hr/employees";
import type { HrSettings } from "@/lib/hr/settings";
import { todayIn } from "@/lib/mailer/automations";
import {
  getHrSettings,
  HrSetupError,
  importEmployees,
  listEmployees,
  recentHrActivity,
  saveEmployee,
  saveHrSettings,
  setEmploymentStatus,
  type HrActivity,
  type ImportResult,
} from "@/services/hr/employees";
import { syncEmployeesToContacts, type ContactSyncResult } from "@/services/hr/contact-sync";

/**
 * HR Management (Event Mailer → HR). The company is the signed-in
 * Business Owner (owner/client admin, admins.id) — never an id from the
 * browser — so every read and write stays inside that one company.
 */
export type HrResult<T> = { success: true; data: T } | { success: false; error: string; setupPending?: boolean };

async function company(): Promise<{ id: string } | { error: string }> {
  const account = await mailerAccount();
  if (!account.ok) return { error: account.error };
  return { id: account.admin.id };
}

function failure(err: unknown): { success: false; error: string; setupPending?: boolean } {
  if (err instanceof HrSetupError) return { success: false, error: err.message, setupPending: true };
  if (err instanceof EmployeeInputError) return { success: false, error: err.message };
  console.error("[hr] action failed", err instanceof Error ? err.message : err);
  return { success: false, error: "Something went wrong. Please try again." };
}

async function withCompany<T>(run: (companyId: string) => Promise<T>): Promise<HrResult<T>> {
  const c = await company();
  if ("error" in c) return { success: false, error: c.error };
  try {
    return { success: true, data: await run(c.id) };
  } catch (err) {
    return failure(err);
  }
}

export interface HrSnapshot {
  employees: Employee[];
  settings: HrSettings;
  /** YYYY-MM-DD in the company's timezone. */
  today: string;
  activity: HrActivity[];
}

export async function loadHrAction(): Promise<HrResult<HrSnapshot>> {
  return withCompany(async (id) => {
    const [employees, settings, activity] = await Promise.all([listEmployees(id), getHrSettings(id), recentHrActivity(id, 15)]);
    return { employees, settings, today: todayIn(Date.now(), settings.timezone), activity };
  });
}

export async function saveEmployeeAction(input: unknown, id?: string): Promise<HrResult<{ employee: Employee; sync: ContactSyncResult }>> {
  if (id !== undefined && !isUuid(id)) return { success: false, error: "That employee no longer exists." };
  return withCompany(async (companyId) => {
    const employee = await saveEmployee(companyId, companyId, input, id);
    const settings = await getHrSettings(companyId);
    return { employee, sync: await syncEmployeesToContacts(companyId, [employee], settings.syncToContacts) };
  });
}

export async function setEmploymentStatusAction(id: string, status: string): Promise<HrResult<Employee>> {
  if (!isUuid(id)) return { success: false, error: "That employee no longer exists." };
  return withCompany((companyId) => setEmploymentStatus(companyId, companyId, id, status));
}

export async function importEmployeesAction(rows: unknown): Promise<HrResult<{ result: ImportResult; sync: ContactSyncResult }>> {
  return withCompany(async (companyId) => {
    const result = await importEmployees(companyId, companyId, rows);
    const imported = new Set(
      (Array.isArray(rows) ? rows : []).map((r) => String((r as { input?: { workEmail?: unknown } })?.input?.workEmail ?? "").trim().toLowerCase()),
    );
    const settings = await getHrSettings(companyId);
    const sync = await syncEmployeesToContacts(companyId, result.employees.filter((e) => imported.has(e.workEmail)), settings.syncToContacts);
    return { result, sync };
  });
}

export async function saveHrSettingsAction(input: unknown): Promise<HrResult<HrSettings>> {
  return withCompany((companyId) => saveHrSettings(companyId, companyId, input));
}

/** Copies every active employee into the Mailer's contacts now (HR Settings → "Copy now"). */
export async function syncAllEmployeesAction(): Promise<HrResult<ContactSyncResult>> {
  return withCompany(async (companyId) => syncEmployeesToContacts(companyId, await listEmployees(companyId), true));
}
