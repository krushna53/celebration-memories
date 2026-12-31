/**
 * The "Role" chosen on the sign-up page (app/signup). Stored on the
 * Supabase Auth user as user_metadata.signup_role — no table of its own.
 *
 *   event_owner    → personal events: the self-serve event wizard (/start)
 *   business_owner → the Email Campaign (Event Mailer) dashboard (/admin/mailer)
 *
 * Pure rules, shared by the form, the server and tests/signup-role.cjs.
 */

export type SignupRole = "event_owner" | "business_owner";

export const SIGNUP_ROLES: readonly { role: SignupRole; label: string; description: string }[] = [
  { role: "event_owner", label: "Event Owner", description: "Birthdays, anniversaries, family celebrations and parties." },
  { role: "business_owner", label: "Business Owner", description: "Employee greetings and email campaigns." },
];

export const BUSINESS_HOME_PATH = "/admin/mailer";
export const EVENT_OWNER_HOME_PATH = "/start";

export function isSignupRole(value: unknown): value is SignupRole {
  return value === "event_owner" || value === "business_owner";
}

/** The role saved on a user at sign-up, if any. */
export function signupRoleOf(metadata: unknown): SignupRole | null {
  const role = (metadata as { signup_role?: unknown } | null | undefined)?.signup_role;
  return isSignupRole(role) ? role : null;
}

/** Where a role starts after sign-up. */
export function homePathForRole(role: SignupRole): string {
  return role === "business_owner" ? BUSINESS_HOME_PATH : EVENT_OWNER_HOME_PATH;
}

/** Passwords for the email sign-up form (Supabase's own minimum is 6; we ask for a little more). */
export function validateNewPassword(password: string, confirm: string): string | null {
  if (password.length < 8) return "Use at least 8 characters for your password.";
  if (password.length > 72) return "Keep the password under 72 characters.";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return "Use at least one letter and one number in your password.";
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}

/**
 * A Business Owner signs up with a company email (info@krushna53.com), not
 * a free mailbox — the Email Campaign dashboard is for companies. Checked
 * by the form, the sign-up action and the Google sign-in callback.
 */
/**
 * True when this sign-in created the account just now: the first sign-in
 * ever, a few minutes old at most. Used to undo a Google sign-up that was
 * refused (a Business Owner with a Gmail address) without ever touching an
 * account someone already had — as a couple, vendor, form owner or host.
 */
export function isBrandNewSignIn(user: { created_at?: string | null; last_sign_in_at?: string | null }, now = Date.now()): boolean {
  const created = Date.parse(user.created_at ?? "");
  const signedIn = Date.parse(user.last_sign_in_at ?? "");
  if (!Number.isFinite(created) || !Number.isFinite(signedIn)) return false;
  return Math.abs(signedIn - created) < 60_000 && now - created >= 0 && now - created < 10 * 60_000;
}

export const COMPANY_EMAIL_REQUIRED = "You need to have a company domain in order to register. Use your work email, like info@yourcompany.com.";

/** Free / personal mailbox providers (and their country variants). */
const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "yahoo.co.uk", "ymail.com", "rocketmail.com",
  "outlook.com", "outlook.in", "hotmail.com", "hotmail.co.in", "hotmail.co.uk", "live.com", "live.in", "msn.com",
  "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me", "zoho.com", "zohomail.com",
  "zohomail.in", "gmx.com", "gmx.net", "gmx.de", "mail.com", "yandex.com", "yandex.ru", "rediffmail.com", "rediff.com",
  "tutanota.com", "tuta.io", "fastmail.com", "hey.com", "qq.com", "163.com", "126.com", "inbox.com", "web.de",
  "mail.ru", "duck.com", "hushmail.com", "lycos.com", "aim.com", "sify.com", "indiatimes.com",
]);

/** True for an address on a company's own domain (not a free mailbox like Gmail). */
export function isCompanyEmail(email: unknown): boolean {
  if (typeof email !== "string") return false;
  const at = email.trim().toLowerCase().lastIndexOf("@");
  if (at < 1) return false;
  const domain = email.trim().toLowerCase().slice(at + 1);
  if (!domain.includes(".")) return false;
  return !FREE_EMAIL_DOMAINS.has(domain);
}
