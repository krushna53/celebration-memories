/**
 * App sign-ins lapse after this long without being used, so a lost or
 * sold phone doesn't keep access to an event forever. Every request bumps
 * last_used_at, so someone who opens the app now and then never notices.
 */
export const MOBILE_SESSION_IDLE_DAYS = 90;

/** Fails closed: a session with no readable timestamp counts as expired. */
export function isMobileSessionExpired(lastUsedAt: string | null | undefined, now = Date.now()): boolean {
  const last = lastUsedAt ? Date.parse(lastUsedAt) : NaN;
  if (!Number.isFinite(last)) return true;
  return now - last > MOBILE_SESSION_IDLE_DAYS * 24 * 60 * 60_000;
}

/** Prefix of the sign-in QR on /admin/simple; the app's scanner (mobile-app/src/lib/signInCode.ts) reads the code after it. */
export const MOBILE_SIGN_IN_QR_PREFIX = "everymoment-signin:";
