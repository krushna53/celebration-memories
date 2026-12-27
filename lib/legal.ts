/**
 * The version of the Terms & Conditions and Privacy Notice people accept.
 * Change it (to the day of the change) whenever app/terms or app/privacy
 * changes in a way people should agree to again: the Event Mailer then asks
 * every company once more. Pure: used by the sign-up forms and the server.
 */
export const LEGAL_VERSION = "2026-12-27";

/** Saved on the login's app_metadata, which only the server can change. */
export interface LegalAcceptance {
  version: string;
  /** When they agreed. */
  at: string;
  /** Where: the sign-up form, Google sign-up, the question after a Google sign-in, or the Event Mailer's own question. */
  via: "email-signup" | "google-signup" | "google-signin" | "mailer";
}

interface UserLike {
  created_at?: string;
  app_metadata?: Record<string, unknown> | null;
  user_metadata?: Record<string, unknown> | null;
}

const isVersion = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Sent with the account by the email sign-up forms, after the box is ticked. */
export const SIGNUP_ACCEPTANCE = { terms_version: LEGAL_VERSION } as const;
/** Added to /auth/callback by the Google sign-up buttons, which can't send account data. */
export const GOOGLE_ACCEPTANCE_PARAM = `&terms=${LEGAL_VERSION}`;

/** Added by the login page's Google button: ask anyone who hasn't agreed yet (app/accept-terms). */
export const ASK_TERMS_PARAM = "&ask_terms=1";

/** Every version this person agreed to, oldest first. */
export function legalAcceptances(user: UserLike | null | undefined): LegalAcceptance[] {
  const saved = user?.app_metadata?.legal_acceptances;
  const list = Array.isArray(saved) ? (saved as LegalAcceptance[]).filter((a) => isVersion(a?.version)) : [];
  // Not copied over yet: what the sign-up form sent, dated when the account was made.
  const sent = user?.user_metadata?.terms_version;
  if (isVersion(sent) && user?.created_at && !list.some((a) => a.version === sent)) {
    return [{ version: sent, at: user.created_at, via: "email-signup" }, ...list];
  }
  return list;
}

export function hasAcceptedLatest(user: UserLike | null | undefined): boolean {
  return legalAcceptances(user).some((a) => a.version === LEGAL_VERSION);
}

/** "27 December 2026" */
export function legalDateLabel(version: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${version}T00:00:00Z`));
}
