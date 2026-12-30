import type { MailerCompanyProfile, MailerCompanyProfileInput, MailerData } from "@/types/mailer";

/**
 * Company Profile (Event Mailer → Company Profile): the company's own name
 * and address, kept once for the whole company instead of on every
 * contact. Filled into emails as {{company_name}} / {{company_address}}
 * (lib/mailer/tokens.ts), into team announcements and social cards.
 * Shared by mock mode, live mode and the form, so the rules match.
 */

export const COMPANY_NAME_MAX = 120;
export const COMPANY_ADDRESS_MAX = 400;

export type CompanyProfileCheck = { ok: true; value: MailerCompanyProfileInput } | { ok: false; error: string };

export function cleanCompanyProfileInput(input: unknown): CompanyProfileCheck {
  const raw = (input ?? {}) as Partial<Record<keyof MailerCompanyProfileInput, unknown>>;
  if (raw.name !== undefined && typeof raw.name !== "string") return { ok: false, error: "Enter your company name." };
  if (raw.address !== undefined && typeof raw.address !== "string") return { ok: false, error: "That address couldn't be saved." };
  const name = (raw.name ?? "").replace(/\s+/g, " ").trim();
  // Keep the line breaks of an address, tidy the rest.
  const address = (raw.address ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  if (!name) return { ok: false, error: "Enter your company name." };
  if (name.length > COMPANY_NAME_MAX) return { ok: false, error: `Keep the company name under ${COMPANY_NAME_MAX} characters.` };
  if (address.length > COMPANY_ADDRESS_MAX) return { ok: false, error: `Keep the address under ${COMPANY_ADDRESS_MAX} characters.` };
  return { ok: true, value: { name, address } };
}

/**
 * The saved profile. Companies that typed their name on the Automations
 * page before Company Profile existed still get it as the name.
 */
export function companyProfileOf(data: Pick<MailerData, "companyProfile" | "automations"> | null | undefined): MailerCompanyProfile | null {
  const saved = data?.companyProfile;
  if (saved && typeof saved.name === "string" && saved.name.trim()) {
    return { name: saved.name.trim(), address: typeof saved.address === "string" ? saved.address.trim() : "", updatedAt: saved.updatedAt };
  }
  const legacy = data?.automations?.announcementSchedule?.companyName;
  return typeof legacy === "string" && legacy.trim() ? { name: legacy.trim(), address: "", updatedAt: "" } : null;
}

/** The company's name ("" when not set yet). */
export function companyNameOf(data: Pick<MailerData, "companyProfile" | "automations"> | null | undefined): string {
  return companyProfileOf(data)?.name ?? "";
}

/** The values the email tokens need. */
export function companyTokenInputOf(data: Pick<MailerData, "companyProfile" | "automations"> | null | undefined): { name: string; address: string } {
  const profile = companyProfileOf(data);
  return { name: profile?.name ?? "", address: profile?.address ?? "" };
}
