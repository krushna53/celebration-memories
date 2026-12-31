import { isValidEmail, normalizeEmail } from "@/lib/mailer/email";
import { EmployeeInputError } from "@/lib/hr/employees";

/** HR Management → Settings (one row per company in hr_settings). */
export interface HrSettings {
  /** IANA zone the onboarding emails are timed in. */
  timezone: string;
  hrContactName: string;
  hrContactEmail: string;
  itSupportEmail: string;
  /** Copy employees into the Mailer's contacts (birthday and work-anniversary emails). */
  syncToContacts: boolean;
}

export const DEFAULT_HR_TIMEZONE = "Asia/Kolkata";

export const DEFAULT_HR_SETTINGS: HrSettings = {
  timezone: DEFAULT_HR_TIMEZONE,
  hrContactName: "",
  hrContactEmail: "",
  itSupportEmail: "",
  syncToContacts: true,
};

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function cleanHrSettingsInput(input: unknown): HrSettings {
  const raw = (input ?? {}) as Record<string, unknown>;
  const timezone = typeof raw.timezone === "string" && raw.timezone.trim() ? raw.timezone.trim() : DEFAULT_HR_TIMEZONE;
  if (timezone.length > 64 || !isTimeZone(timezone)) throw new EmployeeInputError("Pick a timezone from the list.");
  const email = (value: unknown, label: string) => {
    const v = normalizeEmail(typeof value === "string" ? value : "");
    if (v && !isValidEmail(v)) throw new EmployeeInputError(`${label} isn't a valid email address.`);
    return v;
  };
  return {
    timezone,
    hrContactName: typeof raw.hrContactName === "string" ? raw.hrContactName.replace(/\s+/g, " ").trim().slice(0, 120) : "",
    hrContactEmail: email(raw.hrContactEmail, "The HR contact email"),
    itSupportEmail: email(raw.itSupportEmail, "The IT support email"),
    syncToContacts: raw.syncToContacts !== false,
  };
}
