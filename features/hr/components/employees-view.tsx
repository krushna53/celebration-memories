"use client";

import { useMemo, useRef, useState } from "react";
import { Download, Eye, FileUp, Loader2, Pencil, Power, UserPlus } from "lucide-react";

import { useHr } from "@/features/hr/components/hr-provider";
import { importEmployeesAction, saveEmployeeAction, setEmploymentStatusAction } from "@/features/hr/actions";
import type { ContactSyncResult } from "@/services/hr/contact-sync";
import {
  analyzeEmployeeCsv,
  emptyEmployeeInput,
  employeeName,
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_TYPES,
  exportEmployeesCsv,
  filterEmployees,
  labelOf,
  NO_FILTERS,
  ONBOARDING_STATUSES,
  SAMPLE_EMPLOYEES_CSV,
  type Employee,
  type EmployeeFilters,
  type EmployeeImportAnalysis,
  type EmployeeInput,
} from "@/lib/hr/employees";
import { formatMailerDate } from "@/lib/mailer/tokens";
import { cn } from "@/lib/utils";
import { ContactAvatar } from "@/features/mailer/components/contact-photo";
import { EmptyState, ErrorText, Field, inputClasses, Modal, primaryButton, SearchInput, secondaryButton } from "@/features/mailer/components/ui";

const PAGE_SIZE = 50;

function downloadCsv(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** What happened to the Mailer contacts after a save, in a sentence (or null when there's nothing to say). */
function syncNote(sync: ContactSyncResult): string | null {
  if (sync.status === "synced") {
    const parts = [sync.added ? `${sync.added} added to` : "", sync.updated ? `${sync.updated} updated in` : ""].filter(Boolean);
    return parts.length ? `${parts.join(", ")} your Mailer contacts (for birthday and work-anniversary emails).` : null;
  }
  if (sync.status === "failed") return `Saved, but not copied to the Mailer contacts: ${sync.error}`;
  return null;
}

const STATUS_STYLE: Record<Employee["employmentStatus"], string> = {
  active: "bg-emerald-50 text-emerald-700",
  inactive: "bg-navy-950/[0.06] text-navy-700/70",
  withdrawn: "bg-amber-50 text-amber-800",
};

export function EmployeesView() {
  const { snapshot, putEmployee, setEmployees } = useHr();
  const employees = snapshot.employees;
  const [filters, setFilters] = useState<EmployeeFilters>(NO_FILTERS);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [editing, setEditing] = useState<Employee | "new" | null>(null);
  const [viewing, setViewing] = useState<Employee | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const departments = useMemo(() => [...new Set(employees.map((e) => e.department).filter(Boolean))].sort(), [employees]);
  const shown = useMemo(() => filterEmployees(employees, filters), [employees, filters]);
  const nameOf = useMemo(() => new Map(employees.map((e) => [e.id, employeeName(e)])), [employees]);
  const set = <K extends keyof EmployeeFilters>(key: K, value: EmployeeFilters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setLimit(PAGE_SIZE);
  };
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  async function toggleActive(e: Employee) {
    const next = e.employmentStatus === "active" ? "inactive" : "active";
    if (next === "inactive" && !confirm(`Deactivate ${employeeName(e)}? They stay in your records and can be activated again.`)) return;
    setBusyId(e.id);
    setError(null);
    const r = await setEmploymentStatusAction(e.id, next);
    setBusyId(null);
    if (!r.success) return setError(r.error);
    putEmployee(r.data);
    setNotice(`${employeeName(r.data)} is now ${labelOf(EMPLOYMENT_STATUSES, r.data.employmentStatus).toLowerCase()}.`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setEditing("new")} className={primaryButton}>
          <UserPlus size={16} /> Add employee
        </button>
        <button type="button" onClick={() => setImporting(true)} className={secondaryButton}>
          <FileUp size={15} /> Import CSV
        </button>
        <button
          type="button"
          onClick={() => downloadCsv(exportEmployeesCsv(shown), `employees-${snapshot.today}.csv`)}
          disabled={!shown.length}
          className={secondaryButton}
        >
          <Download size={15} /> Export{filtered ? " shown" : ""} ({shown.length})
        </button>
      </div>

      {notice ? <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p> : null}
      <ErrorText>{error}</ErrorText>

      <div className="grid gap-2 rounded-2xl border border-navy-950/[0.07] bg-white p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr]">
        <SearchInput value={filters.query} onChange={(v) => set("query", v)} placeholder="Search name, email, ID, designation..." />
        <select aria-label="Department" className={inputClasses} value={filters.department} onChange={(e) => set("department", e.target.value)}>
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select aria-label="Employment status" className={inputClasses} value={filters.status} onChange={(e) => set("status", e.target.value as EmployeeFilters["status"])}>
          <option value="">Any status</option>
          {EMPLOYMENT_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select aria-label="Onboarding status" className={inputClasses} value={filters.onboarding} onChange={(e) => set("onboarding", e.target.value as EmployeeFilters["onboarding"])}>
          <option value="">Any onboarding</option>
          {ONBOARDING_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <input aria-label="Joined from" title="Joined from" type="date" className={inputClasses} value={filters.joinedFrom} onChange={(e) => set("joinedFrom", e.target.value)} />
        <input aria-label="Joined until" title="Joined until" type="date" className={inputClasses} value={filters.joinedTo} onChange={(e) => set("joinedTo", e.target.value)} />
      </div>

      {!shown.length ? (
        <EmptyState title={employees.length ? "No employees match" : "No employees yet"}>
          {employees.length ? (
            <button type="button" onClick={() => setFilters(NO_FILTERS)} className="underline underline-offset-2">
              Clear the filters
            </button>
          ) : (
            "Add one, or import a CSV of your team."
          )}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-navy-950/[0.07] bg-white">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-navy-950/[0.025] text-xs text-navy-700/60">
              <tr>
                <th className="px-4 py-2.5 font-medium">Employee</th>
                <th className="px-4 py-2.5 font-medium">Department</th>
                <th className="px-4 py-2.5 font-medium">Joining date</th>
                <th className="px-4 py-2.5 font-medium">Reporting manager</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Onboarding</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map((e) => (
                <tr key={e.id} className="border-t border-navy-950/5 align-top">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <ContactAvatar photoUrl={e.photoUrl} firstName={e.firstName} lastName={e.lastName} email={e.workEmail} className="h-9 w-9 text-xs" fallbackClassName="bg-gold-100 text-navy-950" />
                      <div className="min-w-0">
                        <p className="text-navy-950">
                          {employeeName(e)}
                          {e.employeeId ? <span className="ml-1.5 text-xs text-navy-700/50">{e.employeeId}</span> : null}
                        </p>
                        <p className="text-xs text-navy-700/60">{e.workEmail}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-navy-700/80">
                    {e.department || "—"}
                    {e.designation ? <p className="text-xs text-navy-700/50">{e.designation}</p> : null}
                  </td>
                  <td className="px-4 py-3 text-navy-700/80">{e.dateOfJoining ? formatMailerDate(e.dateOfJoining) : "—"}</td>
                  <td className="px-4 py-3 text-navy-700/80">{e.reportingManagerId ? (nameOf.get(e.reportingManagerId) ?? "—") : "—"}</td>
                  <td className="px-4 py-3">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_STYLE[e.employmentStatus])}>{labelOf(EMPLOYMENT_STATUSES, e.employmentStatus)}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-navy-700/75">{labelOf(ONBOARDING_STATUSES, e.onboardingStatus)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => setViewing(e)} className="rounded-lg p-1.5 text-navy-700/60 hover:bg-navy-950/5" aria-label={`View ${employeeName(e)}`} title="View profile">
                        <Eye size={16} />
                      </button>
                      <button type="button" onClick={() => setEditing(e)} className="rounded-lg p-1.5 text-navy-700/60 hover:bg-navy-950/5" aria-label={`Edit ${employeeName(e)}`} title="Edit">
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleActive(e)}
                        disabled={busyId === e.id}
                        className="rounded-lg p-1.5 text-navy-700/60 hover:bg-navy-950/5 disabled:opacity-50"
                        aria-label={e.employmentStatus === "active" ? `Deactivate ${employeeName(e)}` : `Activate ${employeeName(e)}`}
                        title={e.employmentStatus === "active" ? "Deactivate" : "Activate"}
                      >
                        {busyId === e.id ? <Loader2 size={16} className="animate-spin" /> : <Power size={16} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > limit ? (
            <div className="border-t border-navy-950/5 p-3 text-center">
              <button type="button" onClick={() => setLimit((l) => l + PAGE_SIZE)} className={secondaryButton}>
                Show more ({shown.length - limit} left)
              </button>
            </div>
          ) : null}
        </div>
      )}

      {editing ? (
        <EmployeeFormModal
          employee={editing === "new" ? null : editing}
          employees={employees}
          departments={departments}
          onClose={() => setEditing(null)}
          onSaved={(saved, sync) => {
            putEmployee(saved);
            setEditing(null);
            setError(null);
            setNotice([`${employeeName(saved)} saved.`, syncNote(sync)].filter(Boolean).join(" "));
          }}
        />
      ) : null}
      {viewing ? (
        <EmployeeProfileModal
          employee={employees.find((x) => x.id === viewing.id) ?? viewing}
          employees={employees}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditing(employees.find((x) => x.id === viewing.id) ?? viewing);
            setViewing(null);
          }}
        />
      ) : null}
      {importing ? (
        <ImportEmployeesModal
          employees={employees}
          onClose={() => setImporting(false)}
          onImported={(list, message) => {
            setEmployees(list);
            setError(null);
            setNotice(message);
          }}
        />
      ) : null}
    </div>
  );
}

// --- add / edit ------------------------------------------------------------------

function toInput(e: Employee): EmployeeInput {
  const input: Partial<Employee> = { ...e };
  delete input.id;
  delete input.onboardingStatus;
  delete input.createdAt;
  delete input.updatedAt;
  return input as EmployeeInput;
}

function EmployeeFormModal({
  employee,
  employees,
  departments,
  onClose,
  onSaved,
}: {
  employee: Employee | null;
  employees: Employee[];
  departments: string[];
  onClose: () => void;
  onSaved: (e: Employee, sync: ContactSyncResult) => void;
}) {
  const [form, setForm] = useState<EmployeeInput>(employee ? toInput(employee) : emptyEmployeeInput());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof EmployeeInput>(key: K, value: EmployeeInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const people = employees.filter((e) => e.id !== employee?.id && e.employmentStatus === "active").sort((a, b) => employeeName(a).localeCompare(employeeName(b)));
  const duplicate = employees.find((e) => e.id !== employee?.id && e.workEmail === form.workEmail.trim().toLowerCase());

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setError(null);
    if (duplicate) return setError(`${employeeName(duplicate)} already has this work email.`);
    setSaving(true);
    const r = await saveEmployeeAction(form, employee?.id);
    setSaving(false);
    if (!r.success) return setError(r.error);
    onSaved(r.data.employee, r.data.sync);
  }

  const text = (key: keyof EmployeeInput, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={label} htmlFor={`emp-${key}`}>
      <input id={`emp-${key}`} className={inputClasses} value={String(form[key] ?? "")} onChange={(e) => set(key, e.target.value as never)} {...props} />
    </Field>
  );
  const personSelect = (key: "reportingManagerId" | "buddyId", label: string) => (
    <Field label={label} htmlFor={`emp-${key}`}>
      <select id={`emp-${key}`} className={inputClasses} value={form[key] ?? ""} onChange={(e) => set(key, e.target.value || null)}>
        <option value="">— None —</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {employeeName(p)}
            {p.designation ? ` (${p.designation})` : ""}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <Modal title={employee ? `Edit ${employeeName(employee)}` : "Add employee"} onClose={onClose} wide>
      <form onSubmit={save} className="space-y-5" noValidate>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-navy-950">Personal details</legend>
          {text("firstName", "First Name *", { required: true, autoComplete: "off" })}
          {text("lastName", "Last Name")}
          <Field label="Work Email *" htmlFor="emp-workEmail">
            <input
              id="emp-workEmail"
              type="email"
              required
              className={cn(inputClasses, duplicate && "border-red-300")}
              value={form.workEmail}
              onChange={(e) => set("workEmail", e.target.value)}
            />
            {duplicate ? <p className="mt-1 text-xs text-red-600">{employeeName(duplicate)} already has this email.</p> : null}
          </Field>
          {text("personalEmail", "Personal Email", { type: "email" })}
          {text("phone", "Phone Number", { type: "tel" })}
          {text("dateOfBirth", "Date of Birth", { type: "date" })}
          {text("photoUrl", "Profile Photo URL", { type: "url", placeholder: "https://..." })}
          {text("emergencyContact", "Emergency Contact", { placeholder: "Name, relation, phone" })}
        </fieldset>

        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-navy-950">Job details</legend>
          {text("employeeId", "Employee ID")}
          {text("employeeCode", "Employee Code")}
          <Field label="Department" htmlFor="emp-department">
            <input id="emp-department" list="emp-departments" className={inputClasses} value={form.department} onChange={(e) => set("department", e.target.value)} />
            <datalist id="emp-departments">
              {departments.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </Field>
          {text("designation", "Designation")}
          {text("dateOfJoining", "Date of Joining", { type: "date" })}
          <Field label="Employment Type" htmlFor="emp-type">
            <select id="emp-type" className={inputClasses} value={form.employmentType} onChange={(e) => set("employmentType", e.target.value as EmployeeInput["employmentType"])}>
              {EMPLOYMENT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          {personSelect("reportingManagerId", "Reporting Manager")}
          {personSelect("buddyId", "Mentor / Buddy")}
          {text("officeLocation", "Office Location", { placeholder: "Mumbai office, or Remote" })}
          {text("probationEndDate", "Probation End Date", { type: "date" })}
          <Field label="Employment Status" htmlFor="emp-status">
            <select id="emp-status" className={inputClasses} value={form.employmentStatus} onChange={(e) => set("employmentStatus", e.target.value as EmployeeInput["employmentStatus"])}>
              {EMPLOYMENT_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        </fieldset>

        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : null}
            {employee ? "Save changes" : "Add employee"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// --- profile -----------------------------------------------------------------------

function EmployeeProfileModal({ employee: e, employees, onClose, onEdit }: { employee: Employee; employees: Employee[]; onClose: () => void; onEdit: () => void }) {
  const nameOf = new Map(employees.map((x) => [x.id, employeeName(x)]));
  const reports = employees.filter((x) => x.reportingManagerId === e.id);
  const date = (d: string) => (d ? formatMailerDate(d) : "—");
  const rows: [string, string][] = [
    ["Employee ID", e.employeeId || "—"],
    ["Employee Code", e.employeeCode || "—"],
    ["Work Email", e.workEmail],
    ["Personal Email", e.personalEmail || "—"],
    ["Phone", e.phone || "—"],
    ["Department", e.department || "—"],
    ["Designation", e.designation || "—"],
    ["Date of Joining", date(e.dateOfJoining)],
    ["Date of Birth", date(e.dateOfBirth)],
    ["Employment Type", labelOf(EMPLOYMENT_TYPES, e.employmentType)],
    ["Reporting Manager", e.reportingManagerId ? (nameOf.get(e.reportingManagerId) ?? "—") : "—"],
    ["Mentor / Buddy", e.buddyId ? (nameOf.get(e.buddyId) ?? "—") : "—"],
    ["Office Location", e.officeLocation || "—"],
    ["Employment Status", labelOf(EMPLOYMENT_STATUSES, e.employmentStatus)],
    ["Onboarding Status", labelOf(ONBOARDING_STATUSES, e.onboardingStatus)],
    ["Probation End Date", date(e.probationEndDate)],
    ["Emergency Contact", e.emergencyContact || "—"],
  ];
  return (
    <Modal title={employeeName(e)} onClose={onClose} wide>
      <div className="flex items-center gap-4">
        <ContactAvatar photoUrl={e.photoUrl} firstName={e.firstName} lastName={e.lastName} email={e.workEmail} className="h-16 w-16 text-lg" fallbackClassName="bg-gold-100 text-navy-950" />
        <div>
          <p className="text-navy-950">{[e.designation, e.department].filter(Boolean).join(" · ") || "—"}</p>
          <p className="text-sm text-navy-700/60">{e.workEmail}</p>
        </div>
      </div>
      <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-navy-700/55">{k}</dt>
            <dd className="text-navy-950">{v}</dd>
          </div>
        ))}
      </dl>
      {reports.length ? (
        <div className="mt-5">
          <p className="text-xs text-navy-700/55">Direct reports ({reports.length})</p>
          <p className="mt-1 text-sm text-navy-950">{reports.map(employeeName).join(", ")}</p>
        </div>
      ) : null}
      <p className="mt-5 rounded-xl bg-navy-950/[0.03] px-3 py-2 text-xs text-navy-700/65">
        Onboarding progress (checklist, emails, training and surveys) appears here once onboarding workflows are set up.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Close
        </button>
        <button type="button" onClick={onEdit} className={primaryButton}>
          <Pencil size={15} /> Edit
        </button>
      </div>
    </Modal>
  );
}

// --- CSV import ----------------------------------------------------------------------

function ImportEmployeesModal({ employees, onClose, onImported }: { employees: Employee[]; onClose: () => void; onImported: (list: Employee[], message: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<EmployeeImportAnalysis | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ message: string; unmatched: { workEmail: string; field: string; email: string }[] } | null>(null);

  async function pick(file: File | undefined) {
    setError(null);
    setAnalysis(null);
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") {
      setError("Choose a .csv file. In Excel: File → Save As → CSV UTF-8, then import that file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) return setError("That file is larger than 5 MB.");
    setFileName(file.name);
    const result = analyzeEmployeeCsv(await file.text(), employees);
    if (result.fatalError) return setError(result.fatalError);
    setAnalysis(result);
  }

  async function run() {
    if (!analysis?.employees.length) return;
    setSaving(true);
    setError(null);
    const r = await importEmployeesAction(analysis.employees);
    setSaving(false);
    if (!r.success) return setError(r.error);
    const { result, sync } = r.data;
    const message = [`Imported: ${result.created} added, ${result.updated} updated.`, syncNote(sync)].filter(Boolean).join(" ");
    onImported(result.employees, message);
    setDone({ message, unmatched: result.unmatched });
  }

  const problems = analysis?.rows.filter((r) => r.outcome === "invalid" || r.outcome === "duplicate_in_file") ?? [];

  return (
    <Modal title="Import employees" onClose={onClose} wide>
      {done ? (
        <div className="space-y-4">
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{done.message}</p>
          {done.unmatched.length ? (
            <div>
              <p className="text-sm text-navy-950">These managers / buddies aren&rsquo;t employees yet, so they weren&rsquo;t linked:</p>
              <ul className="mt-2 max-h-48 overflow-y-auto text-xs text-navy-700/75">
                {done.unmatched.map((u, i) => (
                  <li key={i}>
                    {u.workEmail}: {u.field} {u.email}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className={primaryButton}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-navy-700/75">
            Needs <strong>Work Email</strong> and <strong>First Name</strong> (or Name) columns. Also read: Employee ID, Last Name, Personal Email, Phone,
            Department, Designation, Date of Joining, Date of Birth, Employment Type, Reporting Manager and Mentor / Buddy (their work emails), Office
            Location, Status, Probation End Date, Emergency Contact, Photo URL. Someone already here (same work email) is updated, not added twice. From
            Excel, save the sheet as <em>CSV UTF-8</em> first.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className={primaryButton}>
              <FileUp size={15} /> {fileName ? "Choose another file" : "Choose CSV file"}
            </button>
            <button type="button" onClick={() => downloadCsv(SAMPLE_EMPLOYEES_CSV, "employees-sample.csv")} className={secondaryButton}>
              <Download size={15} /> Sample file
            </button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
          </div>
          {fileName ? <p className="text-xs text-navy-700/60">{fileName}</p> : null}

          {analysis ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Count label="New" value={analysis.counts.new} />
                <Count label="Updates" value={analysis.counts.update} />
                <Count label="Invalid" value={analysis.counts.invalid} bad />
                <Count label="Duplicate in file" value={analysis.counts.duplicate_in_file} bad />
              </div>
              {problems.length ? (
                <div className="max-h-56 overflow-y-auto rounded-xl border border-navy-950/[0.07]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-navy-950/[0.025] text-navy-700/60">
                      <tr>
                        <th className="px-3 py-2 font-medium">Row</th>
                        <th className="px-3 py-2 font-medium">Employee</th>
                        <th className="px-3 py-2 font-medium">Problem</th>
                      </tr>
                    </thead>
                    <tbody>
                      {problems.map((p) => (
                        <tr key={p.line} className="border-t border-navy-950/5">
                          <td className="px-3 py-1.5 tabular-nums">{p.line}</td>
                          <td className="px-3 py-1.5">{p.name || p.workEmail || "—"}</td>
                          <td className="px-3 py-1.5 text-red-700">{p.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : null}

          <ErrorText>{error}</ErrorText>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={secondaryButton}>
              Cancel
            </button>
            <button type="button" onClick={() => void run()} disabled={!analysis?.employees.length || saving} className={primaryButton}>
              {saving ? <Loader2 size={16} className="animate-spin" /> : null}
              Import {analysis?.employees.length ?? 0} employees
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Count({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <div className="rounded-xl bg-navy-950/[0.035] px-3 py-2">
      <p className="text-xs text-navy-700/60">{label}</p>
      <p className={cn("text-lg font-semibold tabular-nums", bad && value ? "text-red-700" : "text-navy-950")}>{value}</p>
    </div>
  );
}
