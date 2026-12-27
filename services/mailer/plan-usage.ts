import "server-only";
import type { Transaction } from "firebase-admin/firestore";

import type { EmailProviderId } from "@/types/mailer-email-config";
import { emailAllowance, emailLimitMessage, isMailerPlanId, mailerPlan, OWN_RESEND_MESSAGE, usageMonth, type MailerPlan, type MailerPlanId } from "@/lib/mailer/plans";
import { MailerError } from "@/features/mailer/repository/types";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";

/**
 * Which plan a company is on, and how many emails it has used this month:
 *   mailerTenants/{tenantId}/billing/plan        { plan, setBy, setAt }
 *   mailerTenants/{tenantId}/usage/{YYYY-MM}     { emails }
 *
 * Emails are counted BEFORE they're sent (a reservation, in a transaction),
 * so two sends at once can't both use the last of the allowance; ones that
 * fail are given back afterwards. If a send dies halfway, its reservation
 * stays counted — the safe direction, since shared emails cost us money.
 *
 * Shared sending is always limited. Sending through a company's own account
 * (and the contact limit) is only limited once MAILER_PLAN_LIMITS=on, so
 * plans can be assigned to existing companies before anything is enforced.
 */

export function planLimitsOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.MAILER_PLAN_LIMITS ?? "").trim().toLowerCase() === "on";
}

const planRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("billing").doc("plan");
const usageRef = (tenantId: string, month: string) => mailerTenantDoc(tenantId).collection("usage").doc(month);

const countOf = (value: unknown) => (typeof value === "number" && value > 0 ? value : 0);

export async function planOf(tenantId: string): Promise<MailerPlan> {
  return mailerPlan((await planRef(tenantId).get()).get("plan"));
}

export async function setPlan(tenantId: string, plan: unknown, setBy: string): Promise<MailerPlanId> {
  if (!isMailerPlanId(plan)) throw new MailerError("Pick a plan.");
  await planRef(tenantId).set({ plan, setBy, setAt: new Date().toISOString() });
  return plan;
}

export async function emailsUsed(tenantId: string, month = usageMonth(Date.now())): Promise<number> {
  return countOf((await usageRef(tenantId, month).get()).get("emails"));
}

export interface Reservation {
  tenantId: string;
  month: string;
  /** How many emails may be sent (less than asked only with `partial`). */
  granted: number;
  /** Why some weren't granted. */
  message: string | null;
}

interface ReserveOptions {
  /** The provider the emails go through — "shared" is always limited. */
  provider: EmailProviderId;
  /** Grant what's left instead of refusing the whole request. */
  partial?: boolean;
}

/** Counts `wanted` emails inside a caller's transaction. Reads first, then writes — call it before the caller's own writes. */
export async function reserveEmailsIn(tx: Transaction, tenantId: string, wanted: number, options: ReserveOptions): Promise<Reservation> {
  const month = usageMonth(Date.now());
  const ref = usageRef(tenantId, month);
  const [planSnap, usageSnap] = await tx.getAll(planRef(tenantId), ref);
  const plan = mailerPlan(planSnap!.get("plan"));
  const used = countOf(usageSnap!.get("emails"));
  const limited = options.provider === "shared" || planLimitsOn();
  const ownResendBlocked = limited && options.provider === "resend" && plan.resend !== "own";
  const left = !limited ? wanted : ownResendBlocked ? 0 : Math.max(0, emailAllowance(plan, options.provider) - used);
  const message = wanted <= left ? null : ownResendBlocked ? OWN_RESEND_MESSAGE : emailLimitMessage(plan, options.provider, used, wanted);
  if (message && !options.partial) throw new MailerError(message);
  const granted = Math.min(wanted, left);
  if (granted > 0) tx.set(ref, { emails: used + granted, updatedAt: new Date().toISOString() });
  return { tenantId, month, granted, message };
}

export function reserveEmails(tenantId: string, wanted: number, options: ReserveOptions): Promise<Reservation> {
  return mailerFirestore().runTransaction((tx) => reserveEmailsIn(tx, tenantId, wanted, options));
}

/** Gives back emails that were counted but not sent. Never throws — a lost refund mustn't break a send that worked. */
export async function releaseEmails(reservation: Pick<Reservation, "tenantId" | "month">, unsent: number): Promise<void> {
  if (unsent <= 0) return;
  const ref = usageRef(reservation.tenantId, reservation.month);
  try {
    await mailerFirestore().runTransaction(async (tx) => {
      const used = countOf((await tx.get(ref)).get("emails"));
      tx.set(ref, { emails: Math.max(0, used - unsent), updatedAt: new Date().toISOString() });
    });
  } catch (err) {
    console.error("[mailer] couldn't give back unsent emails", { name: (err as Error)?.name });
  }
}
