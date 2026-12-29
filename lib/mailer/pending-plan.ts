import { isMailerPlanId, type MailerPlanId } from "@/lib/mailer/plans";

/**
 * A plan picked on the /email-campaigns landing page, remembered in this
 * browser until the Mailer opens. A new visitor signs up (and may confirm
 * their email) in between, so a URL parameter wouldn't survive; the Mailer
 * then opens Plan & usage with that plan's checkout, the same dialog as
 * clicking "Choose …" there. Browser-only. Nothing is charged by this —
 * it only pre-opens the checkout.
 */

const KEY = "everymoment.mailer.pendingPlan";
/** Older picks are ignored — they'd open a checkout nobody remembers asking for. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function rememberPendingPlan(planId: MailerPlanId): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ planId, at: Date.now() }));
  } catch {
    // Private mode / storage off: the visitor just picks the plan again in the Mailer.
  }
}

function read(): MailerPlanId | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { planId?: unknown; at?: unknown };
    if (!isMailerPlanId(parsed.planId) || typeof parsed.at !== "number" || Date.now() - parsed.at > MAX_AGE_MS) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return parsed.planId;
  } catch {
    return null;
  }
}

/** The remembered plan, left in place (the Mailer shell uses it to open Plan & usage). */
export function peekPendingPlan(): MailerPlanId | null {
  return read();
}

/** The remembered plan, cleared so the checkout opens only once. */
export function takePendingPlan(): MailerPlanId | null {
  const planId = read();
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  return planId;
}
