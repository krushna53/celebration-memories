import "server-only";
import { createHash } from "node:crypto";

import { todayIn } from "@/lib/mailer/automations";
import { normalizeEmail } from "@/lib/mailer/email";
import { addToDay, healthOf, pauseNeeded, recentDays, totalsOf, type BlockReason, type SendingHealth, type SendingPause } from "@/lib/mailer/sending-health";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";

/**
 * Protects the shared Resend account (rules: lib/mailer/sending-health.ts):
 *   mailerSharedBlocked/{sha256(address)}              { reason, at }
 *   mailerTenants/{tenantId}/billing/sharedSending     { days, paused }
 *
 * A blocked address is blocked for every company on shared sending — Resend
 * does the same with its own suppression list — so it's stored only as a
 * hash, with nothing about who had it as a contact.
 */

export const healthRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("billing").doc("sharedSending");

const blockRef = (email: string) => mailerFirestore().collection("mailerSharedBlocked").doc(createHash("sha256").update(normalizeEmail(email)).digest("hex"));

export async function blockAddress(email: string, reason: BlockReason): Promise<void> {
  await blockRef(email).set({ reason, at: new Date().toISOString() });
}

/** False when it wasn't blocked. */
export async function unblockAddress(email: string): Promise<boolean> {
  const ref = blockRef(email);
  if (!(await ref.get()).exists) return false;
  await ref.delete();
  return true;
}

/** Why each address is blocked (null = it isn't), in order. */
export async function blockReasons(emails: string[]): Promise<(BlockReason | null)[]> {
  if (emails.length === 0) return [];
  const snaps = await mailerFirestore().getAll(...emails.map(blockRef));
  return snaps.map((s) => (s.exists ? (s.get("reason") as BlockReason) : null));
}

export async function sendingHealth(tenantId: string): Promise<SendingHealth> {
  const health = healthOf((await healthRef(tenantId).get()).data());
  return { ...health, days: recentDays(health.days, todayIn(Date.now())) };
}

/**
 * Counts a bounce or complaint against the company and pauses it when there
 * are too many. Returns the pause when this report caused it. A report that
 * was already counted changes nothing.
 */
export async function countProblem(tenantId: string, reason: BlockReason, emailId: string): Promise<SendingPause | null> {
  const ref = healthRef(tenantId);
  return mailerFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    // Never sent anything, or deleted since.
    if (!snap.exists) return null;
    const health = healthOf(snap.data());
    const field = reason === "bounced" ? "bounced" : "complained";
    if (Object.values(health.days).some((d) => d[field].includes(emailId))) return null;
    const today = todayIn(Date.now());
    const days = recentDays(health.days, today);
    addToDay(days, today, { [field]: emailId });
    const started = health.paused ? null : pauseNeeded(totalsOf(days), new Date().toISOString());
    tx.set(ref, { days, paused: health.paused ?? started } satisfies SendingHealth);
    return started;
  });
}

/** Owner only (checked by the caller). Resuming starts the counting afresh, or the next bounce would pause it again. */
export async function setSharedPause(tenantId: string, paused: boolean): Promise<void> {
  const ref = healthRef(tenantId);
  await mailerFirestore().runTransaction(async (tx) => {
    const health = healthOf((await tx.get(ref)).data());
    const next: SendingHealth = paused
      ? { ...health, paused: health.paused ?? { reason: "manual", at: new Date().toISOString(), count: 0, sent: 0 } }
      : { days: health.paused ? {} : health.days, paused: null };
    tx.set(ref, next);
  });
}
