import "server-only";
import { randomUUID } from "node:crypto";
import type { CollectionReference, DocumentData, DocumentReference, Firestore } from "firebase-admin/firestore";

import { mailerFirestore, MailerFirestoreSetupError, mailerTenantDoc } from "@/services/mailer-firestore";
import {
  cleanEmployeeInput,
  emptyEmployeeInput,
  EmployeeInputError,
  EMPLOYMENT_STATUSES,
  type Employee,
  type EmployeeInput,
  type EmploymentStatus,
  type ImportEmployee,
} from "@/lib/hr/employees";
import { cleanHrSettingsInput, DEFAULT_HR_SETTINGS, type HrSettings } from "@/lib/hr/settings";

/**
 * HR Management data, in Firestore (the same project as the Event Mailer's
 * live data, services/mailer-firestore.ts):
 *
 *   mailerTenants/{companyId}/hrEmployees/{id}    one doc per employee (id = uuid)
 *   mailerTenants/{companyId}/hr/settings         the company's HR settings
 *   mailerTenants/{companyId}/hrActivity/{id}     audit log, newest first by createdAt
 *
 * `companyId` is always the signed-in Business Owner's admins.id, worked out
 * on the server (features/hr/actions.ts) — never an id from the browser.
 * Every read and write goes under that company's own document, so one
 * company can't reach another's employees, and a manager or buddy can only
 * be picked from the same subcollection. Only the server's Admin SDK reaches
 * these documents; the project's security rules deny every browser access.
 * Deleting a company (services/mailer/delete-company.ts) removes them too.
 *
 * Firestore has no unique keys, so "one employee per work email" and "one
 * employee per employee ID" are checked inside a transaction on every save.
 */

export class HrSetupError extends Error {}

const SETUP_MESSAGE = "HR Management can't reach Firebase — add FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY on the server.";

type EmployeeDoc = Omit<Employee, "id"> & { companyId: string };
type Actor = { type: "hr" | "employee" | "manager" | "system"; id: string | null };

function db(): Firestore {
  try {
    return mailerFirestore();
  } catch (err) {
    if (err instanceof MailerFirestoreSetupError) throw new HrSetupError(SETUP_MESSAGE);
    throw err;
  }
}

function tenant(companyId: string): DocumentReference {
  db();
  return mailerTenantDoc(companyId);
}

function employeesCol(companyId: string): CollectionReference {
  return tenant(companyId).collection("hrEmployees");
}

/** Our own errors pass through; Firestore errors become one message for HR (and are logged). */
async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof HrSetupError || err instanceof EmployeeInputError) throw err;
    const code = (err as { code?: unknown })?.code;
    // 5 NOT_FOUND (no Firestore database) / 7 PERMISSION_DENIED (wrong service account).
    if (code === 5 || code === 7) throw new HrSetupError(SETUP_MESSAGE);
    console.error("[hr] firestore error", { code, message: err instanceof Error ? err.message : String(err) });
    throw new Error("Couldn't reach the HR database. Please try again.");
  }
}

function fromDoc(id: string, data: DocumentData | undefined): Employee {
  const d = (data ?? {}) as Partial<EmployeeDoc>;
  return {
    ...emptyEmployeeInput(),
    onboardingStatus: "not_started",
    createdAt: "",
    updatedAt: "",
    ...Object.fromEntries(Object.entries(d).filter(([k]) => k !== "companyId")),
    id,
  } as Employee;
}

function byName(a: Employee, b: Employee): number {
  return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, "en", { sensitivity: "base" });
}

export async function listEmployees(companyId: string): Promise<Employee[]> {
  return guard(async () => {
    const snap = await employeesCol(companyId).limit(5000).get();
    return snap.docs.map((d) => fromDoc(d.id, d.data())).sort(byName);
  });
}

export async function logHrActivity(companyId: string, actor: Actor, action: string, employeeId: string | null, details: Record<string, unknown> = {}): Promise<void> {
  try {
    await tenant(companyId)
      .collection("hrActivity")
      .doc(randomUUID())
      .set({ companyId, actorType: actor.type, actorId: actor.id, employeeId, action, details, createdAt: new Date().toISOString() });
  } catch (err) {
    // The audit entry must not undo the change it describes — but it's reported.
    console.error("[hr] activity log failed", { action, message: err instanceof Error ? err.message : String(err) });
  }
}

/** Adds (no id) or edits one employee. Duplicate email / employee ID and outside managers are refused inside one transaction. */
export async function saveEmployee(companyId: string, actorId: string, rawInput: unknown, id?: string): Promise<Employee> {
  const input = cleanEmployeeInput(rawInput, id);
  const result = await guard(async () => {
    const col = employeesCol(companyId);
    return db().runTransaction(async (tx) => {
      const sameEmail = await tx.get(col.where("workEmail", "==", input.workEmail).limit(2));
      const sameCode = input.employeeId ? await tx.get(col.where("employeeId", "==", input.employeeId).limit(2)) : null;
      const people = [...new Set([input.reportingManagerId, input.buddyId].filter((x): x is string => Boolean(x)))];
      const peopleSnaps = people.length ? await tx.getAll(...people.map((p) => col.doc(p))) : [];
      const before = id ? await tx.get(col.doc(id)) : null;

      if (before && !before.exists) throw new EmployeeInputError("That employee no longer exists.");
      if (sameEmail.docs.some((d) => d.id !== id)) throw new EmployeeInputError("Another employee already has this work email.");
      if (sameCode?.docs.some((d) => d.id !== id)) throw new EmployeeInputError("Another employee already has this employee ID.");
      if (peopleSnaps.some((s) => !s.exists)) throw new EmployeeInputError("Pick the manager and buddy from your own employees.");

      const now = new Date().toISOString();
      if (before) {
        const old = fromDoc(before.id, before.data());
        const next: EmployeeDoc = { ...old, ...input, companyId, updatedAt: now };
        delete (next as Partial<Employee>).id;
        tx.set(before.ref, next);
        const changed = (Object.keys(input) as (keyof EmployeeInput)[]).filter((k) => String(input[k] ?? "") !== String(old[k] ?? ""));
        return { employee: fromDoc(before.id, next), changed };
      }
      const newId = randomUUID();
      const doc: EmployeeDoc = { ...input, companyId, onboardingStatus: "not_started", createdAt: now, updatedAt: now };
      tx.create(col.doc(newId), doc);
      return { employee: fromDoc(newId, doc), changed: null };
    });
  });
  if (result.changed) await logHrActivity(companyId, { type: "hr", id: actorId }, "employee.updated", result.employee.id, { fields: result.changed });
  else await logHrActivity(companyId, { type: "hr", id: actorId }, "employee.created", result.employee.id);
  return result.employee;
}

/** Activate / deactivate (or mark withdrawn before joining). Employees are never deleted from here. */
export async function setEmploymentStatus(companyId: string, actorId: string, id: string, status: unknown): Promise<Employee> {
  const next = EMPLOYMENT_STATUSES.find((s) => s.value === status)?.value as EmploymentStatus | undefined;
  if (!next) throw new EmployeeInputError("That status isn't valid.");
  const employee = await guard(() =>
    db().runTransaction(async (tx) => {
      const ref = employeesCol(companyId).doc(id);
      const snap = await tx.get(ref);
      if (!snap.exists) throw new EmployeeInputError("That employee no longer exists.");
      const patch = { employmentStatus: next, updatedAt: new Date().toISOString() };
      tx.update(ref, patch);
      return fromDoc(id, { ...snap.data(), ...patch });
    }),
  );
  await logHrActivity(companyId, { type: "hr", id: actorId }, "employee.status_changed", id, { status: next });
  return employee;
}

export interface ImportResult {
  created: number;
  updated: number;
  /** Manager / buddy emails that aren't employees of this company. */
  unmatched: { workEmail: string; field: "manager" | "buddy"; email: string }[];
  employees: Employee[];
}

/**
 * Saves the rows of an analysed CSV (lib/hr/employees.ts analyzeEmployeeCsv).
 * Matched by work email: existing employees are updated, the rest added.
 * Ids are worked out before anything is written, so a file can list a
 * manager below their team. A manager or buddy email that isn't an employee
 * leaves the current one in place and is reported.
 */
export async function importEmployees(companyId: string, actorId: string, rows: unknown): Promise<ImportResult> {
  if (!Array.isArray(rows) || rows.length === 0) throw new EmployeeInputError("There's nothing to import.");
  if (rows.length > 2000) throw new EmployeeInputError("Import at most 2000 employees at a time.");
  const items: ImportEmployee[] = rows.map((r) => {
    const row = (r ?? {}) as Partial<ImportEmployee>;
    return {
      input: cleanEmployeeInput({ ...(row.input ?? {}), reportingManagerId: null, buddyId: null }),
      managerEmail: typeof row.managerEmail === "string" ? row.managerEmail.trim().toLowerCase() : "",
      buddyEmail: typeof row.buddyEmail === "string" ? row.buddyEmail.trim().toLowerCase() : "",
    };
  });
  const emails = new Set<string>();
  for (const item of items) {
    if (emails.has(item.input.workEmail)) throw new EmployeeInputError(`${item.input.workEmail} is in the file twice.`);
    emails.add(item.input.workEmail);
  }

  const existing = await listEmployees(companyId);
  const byEmail = new Map(existing.map((e) => [e.workEmail, e]));

  // Employee IDs stay unique across the company once the file is applied.
  const codeOf = new Map(existing.map((e) => [e.workEmail, e.employeeId]));
  for (const item of items) codeOf.set(item.input.workEmail, item.input.employeeId);
  const codeOwner = new Map<string, string>();
  for (const [email, code] of codeOf) {
    if (!code) continue;
    const other = codeOwner.get(code);
    if (other) throw new EmployeeInputError(`Employee ID ${code} would belong to both ${other} and ${email}.`);
    codeOwner.set(code, email);
  }

  const idOf = new Map(existing.map((e) => [e.workEmail, e.id]));
  for (const item of items) if (!idOf.has(item.input.workEmail)) idOf.set(item.input.workEmail, randomUUID());

  let created = 0;
  let updated = 0;
  const unmatched: ImportResult["unmatched"] = [];
  const now = new Date().toISOString();

  await guard(async () => {
    const col = employeesCol(companyId);
    for (let i = 0; i < items.length; i += 400) {
      const batch = db().batch();
      for (const item of items.slice(i, i + 400)) {
        const email = item.input.workEmail;
        const id = idOf.get(email) as string;
        const current = byEmail.get(email);
        const link = (field: "manager" | "buddy", other: string, keep: string | null): string | null => {
          if (!other) return keep;
          const found = idOf.get(other);
          if (found && found !== id) return found;
          unmatched.push({ workEmail: email, field, email: other });
          return keep;
        };
        const reportingManagerId = link("manager", item.managerEmail, current?.reportingManagerId ?? null);
        const buddyId = link("buddy", item.buddyEmail, current?.buddyId ?? null);
        if (current) {
          updated += 1;
          batch.set(col.doc(id), { ...item.input, reportingManagerId, buddyId, companyId, updatedAt: now }, { merge: true });
        } else {
          created += 1;
          const doc: EmployeeDoc = { ...item.input, reportingManagerId, buddyId, companyId, onboardingStatus: "not_started", createdAt: now, updatedAt: now };
          batch.set(col.doc(id), doc);
        }
      }
      await batch.commit();
    }
  });
  await logHrActivity(companyId, { type: "hr", id: actorId }, "employees.imported", null, { created, updated, unmatched: unmatched.length });
  return { created, updated, unmatched, employees: await listEmployees(companyId) };
}

// --- settings ------------------------------------------------------------------

function settingsDoc(companyId: string): DocumentReference {
  return tenant(companyId).collection("hr").doc("settings");
}

export async function getHrSettings(companyId: string): Promise<HrSettings> {
  return guard(async () => {
    const snap = await settingsDoc(companyId).get();
    if (!snap.exists) return { ...DEFAULT_HR_SETTINGS };
    const d = (snap.data() ?? {}) as Partial<HrSettings>;
    return {
      timezone: typeof d.timezone === "string" && d.timezone ? d.timezone : DEFAULT_HR_SETTINGS.timezone,
      hrContactName: typeof d.hrContactName === "string" ? d.hrContactName : "",
      hrContactEmail: typeof d.hrContactEmail === "string" ? d.hrContactEmail : "",
      itSupportEmail: typeof d.itSupportEmail === "string" ? d.itSupportEmail : "",
      syncToContacts: typeof d.syncToContacts === "boolean" ? d.syncToContacts : DEFAULT_HR_SETTINGS.syncToContacts,
    };
  });
}

export async function saveHrSettings(companyId: string, actorId: string, input: unknown): Promise<HrSettings> {
  const clean = cleanHrSettingsInput(input);
  await guard(() => settingsDoc(companyId).set({ ...clean, companyId, updatedAt: new Date().toISOString() }));
  await logHrActivity(companyId, { type: "hr", id: actorId }, "settings.updated", null);
  return clean;
}

export interface HrActivity {
  id: string;
  action: string;
  employeeId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export async function recentHrActivity(companyId: string, limit = 20): Promise<HrActivity[]> {
  return guard(async () => {
    const snap = await tenant(companyId).collection("hrActivity").orderBy("createdAt", "desc").limit(limit).get();
    return snap.docs.map((d) => {
      const r = d.data() as { action?: string; employeeId?: string | null; details?: Record<string, unknown>; createdAt?: string };
      return { id: d.id, action: r.action ?? "", employeeId: r.employeeId ?? null, details: r.details ?? {}, createdAt: r.createdAt ?? "" };
    });
  });
}
