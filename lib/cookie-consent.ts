/**
 * The visitor's answer about Microsoft Clarity, kept in this browser only.
 * Pure (no browser globals), so it can be tested on its own.
 */
export const COOKIE_CONSENT_KEY = "em_cookie_consent";
/** Fired by the "Cookie settings" links to open the question again. */
export const COOKIE_SETTINGS_EVENT = "em:cookie-settings";

export type CookieChoice = "accepted" | "declined";

/** Ask again after about six months. */
const ASK_AGAIN_MS = 182 * 86_400_000;

export function serializeCookieChoice(choice: CookieChoice, nowMs: number): string {
  return JSON.stringify({ choice, at: new Date(nowMs).toISOString() });
}

/** The saved answer, or null when there's none, it can't be read, or it's too old. */
export function parseCookieChoice(raw: string | null, nowMs: number): CookieChoice | null {
  try {
    const saved = JSON.parse(raw ?? "null") as { choice?: unknown; at?: unknown } | null;
    if (saved?.choice !== "accepted" && saved?.choice !== "declined") return null;
    const age = nowMs - Date.parse(String(saved.at));
    return age >= 0 && age < ASK_AGAIN_MS ? saved.choice : null;
  } catch {
    return null;
  }
}

/** Never recorded: dashboards show guests' and employees' details, and /display is an unattended screen. */
export function isNeverRecorded(pathname: string): boolean {
  return /^\/(admin|mailer|client-dashboard|business\/dashboard)(\/|$)/.test(pathname) || pathname.endsWith("/display");
}
