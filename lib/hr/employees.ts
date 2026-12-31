import Papa from "papaparse";

import { isValidCalendarDate, normalizeDateInput } from "@/lib/mailer/automations";
import { isValidEmail, normalizeEmail } from "@/lib/mailer/email";

/**
 * HR Management → Employees (docs/hr-onboarding-plan.md, phase 1). Pure
 * rules shared by the form, the server (services/hr/employees.ts) and
 * tests/hr-employees.cjs, so validation is the same everywhere.
 */

export const EMPLOYMENT_TYPES = [
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
  { value: "intern", label: "Intern" },
  { value: "consultant", label: "Consultant" },
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number]["value"];

export const EMPLOYMENT_STATUSES = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "withdrawn", label: "Withdrawn before joining" },
] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number]["value"];

export const ONBOARDING_STATUSES = [
  { value: "not_started", label: "Not started" },
  { value: "scheduled", label: "Scheduled" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number]["value"];

export interface Employee {
  id: string;
  employeeId: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  workEmail: string;
  personalEmail: string;
  phone: string;
  photoUrl: string | null;
  department: string;
  designation: string;
  /** YYYY-MM-DD or "". */
  dateOfJoining: string;
  /** YYYY-MM-DD or "" — used for birthday emails when copied to the Mailer's contacts. */
  dateOfBirth: string;
  employmentType: EmploymentType;
  reportingManagerId: string | null;
  buddyId: string | null;
  officeLocation: string;
  employmentStatus: EmploymentStatus;
  onboardingStatus: OnboardingStatus;
  probationEndDate: string;
  emergencyContact: string;
  createdAt: string;
  updatedAt: string;
}

/** What HR may set. Onboarding status is set by the onboarding engine (later phases), not this form. */
export type EmployeeInput = Omit<Employee, "id" | "onboardingStatus" | "createdAt" | "updatedAt">;

export class EmployeeInputError extends Error {}

const LIMITS = {
  employeeId: 60,
  employeeCode: 60,
  firstName: 80,
  lastName: 80,
  phone: 40,
  department: 80,
  designation: 120,
  officeLocation: 200,
  emergencyContact: 300,
} as const;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function optionalEmail(value: unknown, label: string): string {
  const email = normalizeEmail(typeof value === "string" ? value : "");
  if (email && !isValidEmail(email)) throw new EmployeeInputError(`${label} isn't a valid email address.`);
  return email;
}

function date(value: unknown, label: string): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "";
  const normalized = normalizeDateInput(raw);
  if (!normalized || !isValidCalendarDate(normalized)) throw new EmployeeInputError(`${label} must be a date like 2027-01-15.`);
  return normalized;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID_RE.test(value);

function personRef(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (!isUuid(value)) throw new EmployeeInputError(`Pick the ${label} from the list.`);
  return value.toLowerCase();
}

/** Validates one employee from the form or the import. Throws EmployeeInputError with a message for HR. */
export function cleanEmployeeInput(input: unknown, selfId?: string): EmployeeInput {
  const raw = (input ?? {}) as Record<string, unknown>;
  const firstName = text(raw.firstName, LIMITS.firstName);
  if (!firstName) throw new EmployeeInputError("Enter the employee's first name.");
  const workEmail = normalizeEmail(typeof raw.workEmail === "string" ? raw.workEmail : "");
  if (!workEmail) throw new EmployeeInputError("Enter the employee's work email.");
  if (!isValidEmail(workEmail)) throw new EmployeeInputError("The work email isn't a valid email address.");
  const employmentType = EMPLOYMENT_TYPES.find((t) => t.value === raw.employmentType)?.value ?? "full_time";
  const employmentStatus = EMPLOYMENT_STATUSES.find((s) => s.value === raw.employmentStatus)?.value ?? "active";
  const reportingManagerId = personRef(raw.reportingManagerId, "reporting manager");
  const buddyId = personRef(raw.buddyId, "mentor / buddy");
  if (selfId && (reportingManagerId === selfId.toLowerCase() || buddyId === selfId.toLowerCase())) {
    throw new EmployeeInputError("An employee can't be their own manager or buddy.");
  }
  const photo = typeof raw.photoUrl === "string" ? raw.photoUrl.trim() : "";
  if (photo && (!/^https:\/\//i.test(photo) || photo.length > 2048)) throw new EmployeeInputError("The photo must be an https:// link.");
  return {
    employeeId: text(raw.employeeId, LIMITS.employeeId),
    employeeCode: text(raw.employeeCode, LIMITS.employeeCode),
    firstName,
    lastName: text(raw.lastName, LIMITS.lastName),
    workEmail,
    personalEmail: optionalEmail(raw.personalEmail, "The personal email"),
    phone: text(raw.phone, LIMITS.phone),
    photoUrl: photo || null,
    department: text(raw.department, LIMITS.department),
    designation: text(raw.designation, LIMITS.designation),
    dateOfJoining: date(raw.dateOfJoining, "Date of joining"),
    dateOfBirth: date(raw.dateOfBirth, "Date of birth"),
    employmentType,
    reportingManagerId,
    buddyId,
    officeLocation: text(raw.officeLocation, LIMITS.officeLocation),
    employmentStatus,
    probationEndDate: date(raw.probationEndDate, "Probation end date"),
    emergencyContact: text(raw.emergencyContact, LIMITS.emergencyContact),
  };
}

export function emptyEmployeeInput(): EmployeeInput {
  return {
    employeeId: "",
    employeeCode: "",
    firstName: "",
    lastName: "",
    workEmail: "",
    personalEmail: "",
    phone: "",
    photoUrl: null,
    department: "",
    designation: "",
    dateOfJoining: "",
    dateOfBirth: "",
    employmentType: "full_time",
    reportingManagerId: null,
    buddyId: null,
    officeLocation: "",
    employmentStatus: "active",
    probationEndDate: "",
    emergencyContact: "",
  };
}

export function employeeName(e: Pick<Employee, "firstName" | "lastName">): string {
  return `${e.firstName} ${e.lastName}`.trim();
}

export const labelOf = <T extends string>(list: readonly { value: T; label: string }[], value: T): string =>
  list.find((x) => x.value === value)?.label ?? value;

// --- list filters and dashboard counts ---------------------------------------

export interface EmployeeFilters {
  query: string;
  department: string;
  status: EmploymentStatus | "";
  onboarding: OnboardingStatus | "";
  /** YYYY-MM-DD, inclusive. */
  joinedFrom: string;
  joinedTo: string;
}

export const NO_FILTERS: EmployeeFilters = { query: "", department: "", status: "", onboarding: "", joinedFrom: "", joinedTo: "" };

export function filterEmployees(list: readonly Employee[], f: EmployeeFilters): Employee[] {
  const q = f.query.trim().toLowerCase();
  return list.filter((e) => {
    if (f.department && e.department !== f.department) return false;
    if (f.status && e.employmentStatus !== f.status) return false;
    if (f.onboarding && e.onboardingStatus !== f.onboarding) return false;
    if (f.joinedFrom && (!e.dateOfJoining || e.dateOfJoining < f.joinedFrom)) return false;
    if (f.joinedTo && (!e.dateOfJoining || e.dateOfJoining > f.joinedTo)) return false;
    if (!q) return true;
    return [employeeName(e), e.workEmail, e.personalEmail, e.employeeId, e.employeeCode, e.designation, e.department, e.phone]
      .some((v) => v.toLowerCase().includes(q));
  });
}

export interface EmployeeStats {
  total: number;
  active: number;
  inactive: number;
  newThisMonth: number;
  joiningNext30Days: number;
  onboarding: number;
  completed: number;
  withoutManager: number;
  departments: { name: string; count: number }[];
}

/** Dashboard numbers, all from the real employee rows. `today` is YYYY-MM-DD in the company's timezone. */
export function employeeStats(list: readonly Employee[], today: string): EmployeeStats {
  const month = today.slice(0, 7);
  const in30 = addDays(today, 30);
  const active = list.filter((e) => e.employmentStatus === "active");
  const departments = new Map<string, number>();
  for (const e of active) departments.set(e.department || "No department", (departments.get(e.department || "No department") ?? 0) + 1);
  return {
    total: list.length,
    active: active.length,
    inactive: list.length - active.length,
    newThisMonth: active.filter((e) => e.dateOfJoining.slice(0, 7) === month).length,
    joiningNext30Days: active.filter((e) => e.dateOfJoining > today && e.dateOfJoining <= in30).length,
    onboarding: active.filter((e) => e.onboardingStatus === "scheduled" || e.onboardingStatus === "in_progress").length,
    completed: list.filter((e) => e.onboardingStatus === "completed").length,
    withoutManager: active.filter((e) => !e.reportingManagerId).length,
    departments: [...departments].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  };
}

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// --- CSV import / export ---------------------------------------------------------

type CsvField =
  | "employeeId" | "employeeCode" | "firstName" | "lastName" | "name" | "workEmail" | "personalEmail" | "phone" | "department"
  | "designation" | "dateOfJoining" | "dateOfBirth" | "employmentType" | "managerEmail" | "buddyEmail" | "officeLocation"
  | "employmentStatus" | "probationEndDate" | "emergencyContact" | "photoUrl";

const HEADER_ALIASES: Record<CsvField, string[]> = {
  employeeId: ["employeeid", "empid", "id", "staffid"],
  employeeCode: ["employeecode", "empcode", "code"],
  firstName: ["firstname", "first", "givenname"],
  lastName: ["lastname", "last", "surname", "familyname"],
  name: ["name", "fullname", "employeename"],
  workEmail: ["workemail", "email", "emailaddress", "officialemail", "companyemail"],
  personalEmail: ["personalemail", "privateemail"],
  phone: ["phone", "phonenumber", "mobile", "contactnumber"],
  department: ["department", "dept", "team"],
  designation: ["designation", "title", "jobtitle", "role", "position"],
  dateOfJoining: ["dateofjoining", "joiningdate", "doj", "startdate", "joined"],
  dateOfBirth: ["dateofbirth", "dob", "birthday", "birthdate"],
  employmentType: ["employmenttype", "type", "contracttype"],
  managerEmail: ["reportingmanager", "manager", "manageremail", "reportingmanageremail"],
  buddyEmail: ["mentor", "buddy", "mentorbuddy", "buddyemail", "mentoremail"],
  officeLocation: ["officelocation", "location", "office"],
  employmentStatus: ["employmentstatus", "status"],
  probationEndDate: ["probationenddate", "probationend", "probation"],
  emergencyContact: ["emergencycontact", "emergency"],
  photoUrl: ["photourl", "photo", "profilephoto", "image", "imageurl", "avatar"],
};

const squash = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

function fieldFor(header: string): CsvField | null {
  const key = squash(header);
  for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [CsvField, string[]][]) {
    if (aliases.includes(key)) return field;
  }
  return null;
}

function typeFrom(value: string): EmploymentType | "" {
  const key = squash(value);
  if (!key) return "";
  const map: Record<string, EmploymentType> = {
    fulltime: "full_time", permanent: "full_time", parttime: "part_time", contract: "contract", contractor: "contract",
    intern: "intern", internship: "intern", trainee: "intern", consultant: "consultant", freelancer: "consultant",
  };
  return map[key] ?? "";
}

function statusFrom(value: string): EmploymentStatus | "" {
  const key = squash(value);
  if (!key) return "";
  if (["active", "yes", "working", "employed"].includes(key)) return "active";
  if (["inactive", "no", "left", "exited", "resigned", "terminated"].includes(key)) return "inactive";
  if (["withdrawn", "cancelled", "notjoined"].includes(key)) return "withdrawn";
  return "";
}

export type ImportOutcome = "new" | "update" | "invalid" | "duplicate_in_file";

export interface ImportRow {
  line: number;
  name: string;
  workEmail: string;
  outcome: ImportOutcome;
  message: string;
}

/** One employee ready to save. Managers and buddies are given by email and matched after everyone is saved. */
export interface ImportEmployee {
  input: EmployeeInput;
  managerEmail: string;
  buddyEmail: string;
}

export interface EmployeeImportAnalysis {
  rows: ImportRow[];
  employees: ImportEmployee[];
  counts: Record<ImportOutcome, number>;
  fatalError: string | null;
}

export const MAX_IMPORT_ROWS = 2000;

/**
 * Reads an employee CSV. Existing employees (same work email) are updated,
 * not duplicated; two rows with the same work email or employee ID in one
 * file keep the first. Excel: save the sheet as CSV first.
 */
export function analyzeEmployeeCsv(csv: string, existing: readonly Pick<Employee, "workEmail" | "employeeId">[]): EmployeeImportAnalysis {
  const counts: Record<ImportOutcome, number> = { new: 0, update: 0, invalid: 0, duplicate_in_file: 0 };
  const empty = (fatalError: string): EmployeeImportAnalysis => ({ rows: [], employees: [], counts, fatalError });
  const parsed = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
  const [header, ...body] = parsed.data;
  if (!header) return empty("The file is empty.");
  const fields = header.map(fieldFor);
  if (!fields.includes("workEmail")) return empty("Add a Work Email (or Email) column — it's how employees are matched.");
  if (!fields.includes("firstName") && !fields.includes("name")) return empty("Add a First Name (or Name) column.");
  if (body.length > MAX_IMPORT_ROWS) return empty(`Import at most ${MAX_IMPORT_ROWS} employees at a time.`);

  const known = new Set(existing.map((e) => e.workEmail));
  const knownIds = new Map(existing.filter((e) => e.employeeId).map((e) => [e.employeeId.toLowerCase(), e.workEmail]));
  const seenEmails = new Set<string>();
  const seenIds = new Set<string>();
  const rows: ImportRow[] = [];
  const employees: ImportEmployee[] = [];

  body.forEach((cells, i) => {
    const line = i + 2;
    const v: Partial<Record<CsvField, string>> = {};
    fields.forEach((f, c) => {
      if (f && v[f] === undefined) v[f] = (cells[c] ?? "").trim();
    });
    let firstName = v.firstName ?? "";
    let lastName = v.lastName ?? "";
    if (!firstName && !lastName && v.name) {
      const [first, ...rest] = v.name.split(/\s+/);
      firstName = first ?? "";
      lastName = rest.join(" ");
    }
    const workEmail = normalizeEmail(v.workEmail ?? "");
    const name = `${firstName} ${lastName}`.trim();
    const row = (outcome: ImportOutcome, message: string) => {
      counts[outcome] += 1;
      rows.push({ line, name, workEmail, outcome, message });
    };
    const typeText = v.employmentType ?? "";
    const statusText = v.employmentStatus ?? "";
    if (typeText && !typeFrom(typeText)) return row("invalid", `Unknown employment type "${typeText}".`);
    if (statusText && !statusFrom(statusText)) return row("invalid", `Unknown status "${statusText}".`);
    let input: EmployeeInput;
    try {
      input = cleanEmployeeInput({
        ...v,
        firstName,
        lastName,
        workEmail,
        employmentType: typeFrom(typeText) || "full_time",
        employmentStatus: statusFrom(statusText) || "active",
        reportingManagerId: null,
        buddyId: null,
      });
    } catch (err) {
      return row("invalid", err instanceof EmployeeInputError ? err.message : "This row couldn't be read.");
    }
    const idKey = input.employeeId.toLowerCase();
    if (seenEmails.has(workEmail)) return row("duplicate_in_file", "This work email is already in the file — the first row is kept.");
    if (idKey && seenIds.has(idKey)) return row("duplicate_in_file", "This employee ID is already in the file — the first row is kept.");
    if (idKey && knownIds.has(idKey) && knownIds.get(idKey) !== workEmail) {
      return row("invalid", `Employee ID ${input.employeeId} already belongs to ${knownIds.get(idKey)}.`);
    }
    seenEmails.add(workEmail);
    if (idKey) seenIds.add(idKey);
    const managerEmail = normalizeEmail(v.managerEmail ?? "");
    const buddyEmail = normalizeEmail(v.buddyEmail ?? "");
    if (managerEmail === workEmail || buddyEmail === workEmail) return row("invalid", "An employee can't be their own manager or buddy.");
    employees.push({ input, managerEmail, buddyEmail });
    if (known.has(workEmail)) row("update", "Already an employee — their details will be updated.");
    else row("new", "");
  });

  return { rows, employees, counts, fatalError: null };
}

export const EMPLOYEE_CSV_HEADERS = [
  "Employee ID", "Employee Code", "First Name", "Last Name", "Work Email", "Personal Email", "Phone", "Department", "Designation",
  "Date of Joining", "Date of Birth", "Employment Type", "Reporting Manager", "Mentor / Buddy", "Office Location",
  "Employment Status", "Onboarding Status", "Probation End Date", "Emergency Contact", "Photo URL",
] as const;

/** Employees → CSV in the columns the import reads (manager and buddy by work email). Formula-looking cells are defused. */
export function exportEmployeesCsv(list: readonly Employee[]): string {
  const emailOf = new Map(list.map((e) => [e.id, e.workEmail]));
  const safe = (value: string) => (/^[=@\t\r]/.test(value) || /^[+-](?![\d\s(])/.test(value) ? `'${value}` : value);
  const rows = list.map((e) => [
    safe(e.employeeId), safe(e.employeeCode), safe(e.firstName), safe(e.lastName), e.workEmail, e.personalEmail, safe(e.phone),
    safe(e.department), safe(e.designation), e.dateOfJoining, e.dateOfBirth, labelOf(EMPLOYMENT_TYPES, e.employmentType),
    e.reportingManagerId ? (emailOf.get(e.reportingManagerId) ?? "") : "", e.buddyId ? (emailOf.get(e.buddyId) ?? "") : "",
    safe(e.officeLocation), labelOf(EMPLOYMENT_STATUSES, e.employmentStatus), labelOf(ONBOARDING_STATUSES, e.onboardingStatus),
    e.probationEndDate, safe(e.emergencyContact), e.photoUrl ?? "",
  ]);
  return Papa.unparse({ fields: [...EMPLOYEE_CSV_HEADERS], data: rows }) + "\n";
}

export const SAMPLE_EMPLOYEES_CSV = `Employee ID,First Name,Last Name,Work Email,Phone,Department,Designation,Date of Joining,Date of Birth,Employment Type,Reporting Manager,Mentor / Buddy,Office Location
EMP001,Neha,Kapoor,neha.kapoor@yourcompany.com,+91 98200 11111,Engineering,Engineering Manager,2024-04-01,1988-06-12,Full-time,,,Mumbai
EMP002,Arjun,Rao,arjun.rao@yourcompany.com,+91 98200 22222,Engineering,Software Engineer,2027-01-15,1997-02-03,Full-time,neha.kapoor@yourcompany.com,,Mumbai
EMP003,Sara,Khan,sara.khan@yourcompany.com,,Sales,Sales Executive,2027-01-20,,Contract,,arjun.rao@yourcompany.com,Remote
`;
