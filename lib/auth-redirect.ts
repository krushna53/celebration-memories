/** Accept only local paths. Backslashes and control characters can change URL origins. */
export function safeAuthNext(raw: string | null | undefined, fallback = "/admin?from=login"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(raw)) return fallback;
  try {
    const decoded = decodeURIComponent(raw);
    if (decoded.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(decoded)) return fallback;
    const url = new URL(raw, "https://local.invalid");
    return url.origin === "https://local.invalid" ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch { return fallback; }
}

/** The couple's saved wedding: claims this browser's draft for the signed-in user and opens it. */
export const WEDDING_ACCOUNT_PATH = "/account/weddings/resume";

/** `/login?next=`: only the saved wedding may ask to be opened after sign-in; anything else gets the usual dashboard. */
export function weddingLoginNext(raw: unknown): string | null {
  const next = typeof raw === "string" ? safeAuthNext(raw, "") : "";
  return next === WEDDING_ACCOUNT_PATH || next.startsWith(`${WEDDING_ACCOUNT_PATH}?`) ? next : null;
}
