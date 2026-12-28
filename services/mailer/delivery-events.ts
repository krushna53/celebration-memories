import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

import { sendMailerPausedNotification } from "@/lib/email";
import { isValidEmail, normalizeEmail } from "@/lib/mailer/email";
import { emailDomain } from "@/lib/mailer/email-config/validation";
import { pauseMessage, type BlockReason } from "@/lib/mailer/sending-health";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isSafeFirestoreId } from "@/services/mailer-firestore";
import { sharedDomainOwner } from "@/services/mailer-email-config/shared-sending";
import { markUndeliverableLive } from "@/services/mailer/live-mailer";
import { blockAddress, countProblem } from "@/services/mailer/shared-health";

/**
 * Bounce and spam reports from the shared Resend account
 * (app/api/webhooks/resend-mailer). Resend repeats a report until it gets a
 * 2xx, so every step here can safely run again.
 */

const TOLERANCE_SECONDS = 5 * 60;

/** Resend signs with Svix: base64(HMAC-SHA256("id.timestamp.body")), one or more "v1,<signature>" separated by spaces. */
export function verifyWebhook(secret: string, headers: { id: string | null; timestamp: string | null; signature: string | null }, body: string, nowMs = Date.now()): boolean {
  const { id, timestamp, signature } = headers;
  if (!secret || !id || !timestamp || !signature) return false;
  if (!(Math.abs(nowMs / 1000 - Number(timestamp)) <= TOLERANCE_SECONDS)) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (key.length === 0) return false;
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
  return signature.split(" ").some((part) => {
    const [version, value = ""] = part.split(",");
    const given = Buffer.from(value, "base64");
    return version === "v1" && given.length === expected.length && timingSafeEqual(given, expected);
  });
}

interface ResendEvent {
  type?: unknown;
  data?: { email_id?: unknown; from?: unknown; to?: unknown; tags?: unknown; bounce?: { type?: unknown; subType?: unknown } };
}

/** What the report means for the address. Soft bounces (full mailbox, server busy) are left alone. */
function problemOf(event: ResendEvent): { reason: BlockReason; counts: boolean } | null {
  if (event.type === "email.complained") return { reason: "complaint", counts: true };
  // Resend refused it itself, so it never reached a mail server: block it, but don't count it as a new bounce.
  if (event.type === "email.suppressed") return { reason: "bounced", counts: false };
  if (event.type === "email.bounced" && event.data?.bounce?.type === "Permanent") return { reason: "bounced", counts: event.data.bounce.subType !== "Suppressed" };
  return null;
}

/** The company the email was sent for: the tag every shared email carries, else whoever has the From domain. */
async function companyOf(event: ResendEvent): Promise<string | null> {
  const tag = (event.data?.tags as Record<string, unknown> | undefined)?.company;
  if (typeof tag === "string" && isSafeFirestoreId(tag)) return tag;
  const from = typeof event.data?.from === "string" ? event.data.from : "";
  const address = normalizeEmail(from.match(/<([^<>]+)>\s*$/)?.[1] ?? from);
  return isValidEmail(address) ? sharedDomainOwner(emailDomain(address)) : null;
}

export async function handleDeliveryEvent(input: unknown): Promise<"handled" | "ignored"> {
  const event = (input ?? {}) as ResendEvent;
  const problem = problemOf(event);
  const emailId = event.data?.email_id;
  const to = (Array.isArray(event.data?.to) ? event.data.to : [event.data?.to]).filter((t): t is string => typeof t === "string").map(normalizeEmail).filter(isValidEmail);
  if (!problem || typeof emailId !== "string" || to.length === 0) return "ignored";

  for (const address of to) await blockAddress(address, problem.reason);
  const tenantId = await companyOf(event);
  if (!tenantId) return "handled";
  // Counted before the contacts are updated: the pause matters most, and a retry fixes the rest.
  const paused = problem.counts ? await countProblem(tenantId, problem.reason, emailId) : null;
  if (paused) await tellAboutPause(tenantId, pauseMessage(paused));
  for (const address of to) await markUndeliverableLive(tenantId, { email: address, emailId, reason: problem.reason });
  return "handled";
}

/** Emails the company and the platform owner. Never throws: the pause itself already happened. */
async function tellAboutPause(tenantId: string, message: string): Promise<void> {
  try {
    const { data } = await supabaseAdmin().from("admins").select("email").eq("id", tenantId).maybeSingle<{ email: string }>();
    await sendMailerPausedNotification({ companyEmail: data?.email ?? null, message });
  } catch (err) {
    console.error("[mailer] couldn't send the paused notice", { name: (err as Error)?.name });
  }
}
