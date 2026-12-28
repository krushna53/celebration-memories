import "server-only";
import type { Transaction } from "firebase-admin/firestore";

import type { EmailProviderId } from "@/types/mailer-email-config";
import { aiLimitMessage, currentPlan, emailAllowance, emailLimitMessage, isMailerPlanId, OWN_RESEND_MESSAGE, usageMonth, type MailerPlan, type MailerPlanId, type PlanRecord } from "@/lib/mailer/plans";
import { todayIn } from "@/lib/mailer/automations";
import { addToDay, healthOf, pauseMessage, recentDays, type SendingHealth } from "@/lib/mailer/sending-health";
import { MailerError } from "@/features/mailer/repository/types";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import { healthRef } from "@/services/mailer/shared-health";

/**
 * Which plan a company is on, and how many emails it has used this month:
 *   mailerTenants/{tenantId}/billing/plan        { plan, paidUntil, setBy, setAt }
 *   mailerTenants/{tenantId}/usage/{YYYY-MM}     { emails, ai }
 *
 * Emails are counted BEFORE they're sent (a reservation, in a transaction),
 * so two sends at once can't both use the last of the allowance; ones that
 * fail are given back afterwards. Shared emails are also counted per day for
 * the bounce rate (services/mailer/shared-health.ts), and a paused company
 * gets none. If a send dies halfway, its reservation
 * stays counted — the safe direction, since shared emails cost us money.
 *
 * Shared sending is always limited. Sending through a company's own account
 * (and the contact limit) is only limited once MAILER_PLAN_LIMITS=on, so
 * plans can be assigned to existing companies before anything is enforced.
 * AI requests are always limited too: OpenAI bills us for every one.
 */

export function planLimitsOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.MAILER_PLAN_LIMITS ?? "").trim().toLowerCase() === "on";
}

export const planRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("billing").doc("plan");
const usageRef = (tenantId: string, month: string) => mailerTenantDoc(tenantId).collection("usage").doc(month);

const countOf = (value: unknown) => (typeof value === "number" && value > 0 ? value : 0);

export async function planOf(tenantId: string): Promise<MailerPlan> {
  return currentPlan(await planRecord(tenantId), Date.now());
}

export async function planRecord(tenantId: string): Promise<PlanRecord | undefined> {
  return (await planRef(tenantId).get()).data() as PlanRecord | undefined;
}

/** By the owner: no end date, and it replaces whatever was paid for. */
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
  /** Shared sending: the day these were counted in for the bounce rate. */
  sharedDay?: string | null;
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
  const shared = options.provider === "shared";
  const [planSnap, usageSnap, healthSnap] = await tx.getAll(planRef(tenantId), ref, healthRef(tenantId));
  const health = healthOf(healthSnap!.data());
  if (shared && health.paused) {
    const message = pauseMessage(health.paused);
    if (!options.partial) throw new MailerError(message);
    return { tenantId, month, granted: 0, message };
  }
  const plan = currentPlan(planSnap!.data(), Date.now());
  const used = countOf(usageSnap!.get("emails"));
  const limited = shared || planLimitsOn();
  const ownResendBlocked = limited && options.provider === "resend" && plan.resend !== "own";
  const left = !limited ? wanted : ownResendBlocked ? 0 : Math.max(0, emailAllowance(plan, options.provider) - used);
  const message = wanted <= left ? null : ownResendBlocked ? OWN_RESEND_MESSAGE : emailLimitMessage(plan, options.provider, used, wanted);
  if (message && !options.partial) throw new MailerError(message);
  const granted = Math.min(wanted, left);
  if (granted > 0) tx.set(ref, { emails: used + granted, updatedAt: new Date().toISOString() }, { merge: true });
  const sharedDay = shared && granted > 0 ? todayIn(Date.now()) : null;
  if (sharedDay) {
    const days = recentDays(health.days, sharedDay);
    addToDay(days, sharedDay, { sent: granted });
    tx.set(healthRef(tenantId), { days, paused: null } satisfies SendingHealth);
  }
  return { tenantId, month, granted, message, sharedDay };
}

export function reserveEmails(tenantId: string, wanted: number, options: ReserveOptions): Promise<Reservation> {
  return mailerFirestore().runTransaction((tx) => reserveEmailsIn(tx, tenantId, wanted, options));
}

/** Gives back emails that were counted but not sent. Never throws — a lost refund mustn't break a send that worked. */
export async function releaseEmails(reservation: Pick<Reservation, "tenantId" | "month" | "sharedDay">, unsent: number): Promise<void> {
  if (unsent <= 0) return;
  const ref = usageRef(reservation.tenantId, reservation.month);
  try {
    await mailerFirestore().runTransaction(async (tx) => {
      const [snap, healthSnap] = await tx.getAll(ref, healthRef(reservation.tenantId));
      const used = countOf(snap!.get("emails"));
      if (reservation.sharedDay && healthSnap!.exists) {
        const health = healthOf(healthSnap!.data());
        if (health.days[reservation.sharedDay]) addToDay(health.days, reservation.sharedDay, { sent: -unsent });
        tx.set(healthRef(reservation.tenantId), health);
      }
      tx.set(ref, { emails: Math.max(0, used - unsent), updatedAt: new Date().toISOString() }, { merge: true });
    });
  } catch (err) {
    console.error("[mailer] couldn't give back unsent emails", { name: (err as Error)?.name });
  }
}

export async function aiUsed(tenantId: string, month = usageMonth(Date.now())): Promise<number> {
  return countOf((await usageRef(tenantId, month).get()).get("ai"));
}

/**
 * Runs one AI request and counts it against the plan's monthly limit. Like
 * emails, it's counted first, so requests at the same moment can't share the
 * last one, and given back when it fails.
 */
export async function withAiRequest<T>(tenantId: string, request: () => Promise<T>): Promise<T> {
  const month = usageMonth(Date.now());
  const ref = usageRef(tenantId, month);
  await mailerFirestore().runTransaction(async (tx) => {
    const [planSnap, usageSnap] = await tx.getAll(planRef(tenantId), ref);
    const plan = currentPlan(planSnap!.data(), Date.now());
    const used = countOf(usageSnap!.get("ai"));
    if (used >= plan.aiPerMonth) throw new MailerError(aiLimitMessage(plan));
    tx.set(ref, { ai: used + 1, updatedAt: new Date().toISOString() }, { merge: true });
  });
  try {
    return await request();
  } catch (err) {
    try {
      await mailerFirestore().runTransaction(async (tx) => {
        const used = countOf((await tx.get(ref)).get("ai"));
        tx.set(ref, { ai: Math.max(0, used - 1), updatedAt: new Date().toISOString() }, { merge: true });
      });
    } catch (refundErr) {
      console.error("[mailer] couldn't give back a failed AI request", { name: (refundErr as Error)?.name });
    }
    throw err;
  }
}
