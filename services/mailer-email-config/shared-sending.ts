import "server-only";
import { Resend } from "resend";

import type { SharedDomainRecord, SharedDomainView } from "@/types/mailer-email-config";
import { normalizeEmail } from "@/lib/mailer/email";
import { emailDomain } from "@/lib/mailer/email-config/validation";
import { sanitizeResendError, type ResendErrorLike } from "@/lib/mailer/email-config/resend-errors";
import { configuredBackendName, EmailConfigError } from "@/services/mailer-email-config/backend";
import { createResendTransport } from "@/services/mailer-email-config/resend-transport";
import { EmailDeliveryError, type EmailTransport } from "@/services/mailer-email-config/transport";
import { mailerFirestore } from "@/services/mailer-firestore";
import { BLOCKED_MESSAGE, pauseMessage } from "@/lib/mailer/sending-health";
import { blockReasons, sendingHealth } from "@/services/mailer/shared-health";

/**
 * Shared sending: companies without their own email provider send through
 * EveryMoment's Resend account (MAILER_SHARED_RESEND_API_KEY, Full access),
 * from their own domain.
 *
 * Every company's domain sits in the SAME Resend account, and Resend lets the
 * account's key send from any verified domain in it. So Resend can't keep
 * companies apart — this file does. Each domain belongs to one company:
 *   mailerSharedDomains/{domain} { tenantId, resendId, status, records, … }
 * and nothing is sent unless the sending company owns the From domain here
 * and it's verified. A domain is never handed to another company while it's
 * claimed, even unverified: its real owner may have published the DNS records
 * already, and the next company to click "check" would then own it.
 */

type ApiResult<T> = { data: T | null; error: ResendErrorLike | null };
interface ApiDomain {
  id: string;
  name: string;
  status: string;
  records?: { type: string; name: string; value: string; priority?: number; status?: string }[];
}
interface DomainsClient {
  domains: {
    create(input: { name: string }): Promise<ApiResult<ApiDomain>>;
    get(id: string): Promise<ApiResult<ApiDomain>>;
    verify(id: string): Promise<ApiResult<unknown>>;
    remove(id: string): Promise<ApiResult<unknown>>;
  };
}

interface Claim {
  tenantId: string;
  resendId: string | null;
  status: string;
  records: SharedDomainRecord[];
  updatedAt: string;
}

/** Mailbox providers: nobody can add DNS records there, so they can never be verified. */
const PUBLIC_MAILBOX_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "yahoo.co.in", "yahoo.in",
  "ymail.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "rediffmail.com", "zohomail.com", "zohomail.in", "gmx.com",
]);

export function sharedSendingReady(): boolean {
  return Boolean(sharedKey()) && configuredBackendName() === "firestore";
}

function sharedKey(): string {
  return process.env.MAILER_SHARED_RESEND_API_KEY?.trim() ?? "";
}

function api(): DomainsClient {
  if (!sharedSendingReady()) throw new EmailConfigError("EveryMoment sending isn't set up on this server yet.");
  return new Resend(sharedKey()) as unknown as DomainsClient;
}

const claims = () => mailerFirestore().collection("mailerSharedDomains");

async function call<T>(run: () => Promise<ApiResult<T>>): Promise<T | null> {
  let result: ApiResult<T>;
  try {
    result = await run();
  } catch (err) {
    throw new EmailConfigError(sanitizeResendError(err).message);
  }
  if (result.error) throw new EmailConfigError(sanitizeResendError(result.error).message);
  return result.data;
}

function recordsOf(domain: ApiDomain): SharedDomainRecord[] {
  return (domain.records ?? []).map((r) => ({ type: r.type, name: r.name, value: r.value, priority: r.priority ?? null, verified: r.status === "verified" }));
}

async function ownClaim(tenantId: string, domain: string): Promise<Claim> {
  const claim = (await claims().doc(domain).get()).data() as Claim | undefined;
  if (!claim || claim.tenantId !== tenantId) throw new EmailConfigError(`${domain} isn't set up for your company. Save this configuration again.`);
  return claim;
}

const toView = (domain: string, claim: Claim): SharedDomainView => ({ domain, verified: claim.status === "verified", records: claim.records });

/**
 * Makes sure `fromEmail`'s domain belongs to this company, adding it to
 * Resend the first time. `otherDomainsInUse` are the domains of the company's
 * other shared configurations — one domain per company, since each costs us.
 */
export async function claimSharedDomain(tenantId: string, fromEmail: string, otherDomainsInUse: string[]): Promise<void> {
  const client = api();
  const domain = emailDomain(normalizeEmail(fromEmail));
  if (PUBLIC_MAILBOX_DOMAINS.has(domain)) {
    throw new EmailConfigError(`Use an address on your company's own domain — ${domain} addresses can't be verified for EveryMoment sending.`);
  }
  const other = otherDomainsInUse.find((d) => d !== domain);
  if (other) throw new EmailConfigError(`EveryMoment sending covers one domain per company, and ${other} is already in use. Change or delete that configuration first.`);

  const ref = claims().doc(domain);
  const isNew = await mailerFirestore().runTransaction(async (tx) => {
    const existing = (await tx.get(ref)).data() as Claim | undefined;
    if (existing && existing.tenantId !== tenantId) throw new EmailConfigError(`${domain} is already in use by another account. If it's your domain, contact us.`);
    if (existing?.resendId) return false;
    tx.set(ref, { tenantId, resendId: null, status: "not_started", records: [], updatedAt: new Date().toISOString() } satisfies Claim);
    return true;
  });
  if (!isNew) return;

  try {
    const created = await call(() => client.domains.create({ name: domain }));
    if (!created?.id) throw new EmailConfigError("Couldn't add your domain. Please try again.");
    await ref.update({ resendId: created.id, status: "pending", records: recordsOf(created), updatedAt: new Date().toISOString() });
  } catch (err) {
    await ref.delete().catch(() => {});
    throw err;
  }
}

/** Frees this company's shared domains that none of its configurations use any more. Never throws. */
export async function releaseUnusedSharedDomains(tenantId: string, inUse: string[]): Promise<void> {
  if (!sharedSendingReady()) return;
  try {
    const snap = await claims().where("tenantId", "==", tenantId).get();
    for (const doc of snap.docs) {
      if (inUse.includes(doc.id)) continue;
      const resendId = doc.get("resendId") as string | null;
      // Removed from Resend first: if that fails the claim stays, so nobody else can pick up a domain that's still verified.
      if (resendId) await call(() => api().domains.remove(resendId));
      await doc.ref.delete();
    }
  } catch (err) {
    console.error("[mailer-email-config] couldn't release a shared domain", { name: (err as Error)?.name });
  }
}

/** The DNS records to publish, and whether Resend has verified them. `check` asks Resend to look again. */
export async function sharedDomainView(tenantId: string, fromEmail: string, options: { check: boolean }): Promise<SharedDomainView> {
  const domain = emailDomain(normalizeEmail(fromEmail));
  const claim = await ownClaim(tenantId, domain);
  if (!options.check || !claim.resendId) return toView(domain, claim);
  const client = api();
  const id = claim.resendId;
  let latest = await call(() => client.domains.get(id));
  if (latest && latest.status !== "verified") {
    // Starts a fresh DNS check at Resend; it can take a while, so the result may only show on the next click.
    await call(() => client.domains.verify(id));
    latest = await call(() => client.domains.get(id));
  }
  if (!latest) return toView(domain, claim);
  const next: Claim = { ...claim, status: latest.status, records: latest.records ? recordsOf(latest) : claim.records, updatedAt: new Date().toISOString() };
  await claims().doc(domain).update({ status: next.status, records: next.records, updatedAt: next.updatedAt });
  return toView(domain, next);
}

function notAllowed(message: string, retryable = false): EmailDeliveryError {
  return new EmailDeliveryError({ kind: "sender_rejected", message, responseCode: null, retryable });
}

/** Which company a domain belongs to, or null. */
export async function sharedDomainOwner(domain: string): Promise<string | null> {
  return ((await claims().doc(domain).get()).data() as Claim | undefined)?.tenantId ?? null;
}

/** How often a running send checks whether the company was paused meanwhile. */
const PAUSE_CHECK_MS = 10_000;

/** Sends through the shared account — only from the company's own, verified domain, never to a blocked address or while the company is paused. */
export async function createSharedTransport(tenantId: string, fromEmail: string): Promise<EmailTransport> {
  if (!sharedSendingReady()) throw new EmailConfigError("EveryMoment sending isn't set up on this server yet.");
  const domain = emailDomain(normalizeEmail(fromEmail));
  let verified = (await ownClaim(tenantId, domain)).status === "verified";
  const inner = createResendTransport(sharedKey(), fromEmail, undefined, [{ name: "company", value: tenantId }]);

  const assertAllowed = (from: string) => {
    if (emailDomain(normalizeEmail(from)) !== domain) throw notAllowed("That From address isn't allowed for this configuration.");
    if (!verified) throw notAllowed(`${domain} isn't verified yet. Publish the DNS records shown in Email Settings, then test the connection.`);
  };

  let checkedAt = 0;
  const assertNotPaused = async () => {
    if (Date.now() - checkedAt < PAUSE_CHECK_MS) return;
    const { paused } = await sendingHealth(tenantId);
    if (paused) throw notAllowed(pauseMessage(paused));
    checkedAt = Date.now();
  };

  return {
    async verify() {
      try {
        verified = (await sharedDomainView(tenantId, fromEmail, { check: true })).verified;
      } catch (err) {
        throw err instanceof EmailConfigError ? notAllowed(err.message, true) : err;
      }
      assertAllowed(fromEmail);
    },
    async send(email) {
      assertAllowed(email.from.address);
      await assertNotPaused();
      const [blocked] = await blockReasons([email.to]);
      if (blocked) throw new EmailDeliveryError({ kind: "recipient_rejected", message: BLOCKED_MESSAGE[blocked], responseCode: null, retryable: false });
      return inner.send(email);
    },
    batchLimit: inner.batchLimit,
    async sendBatch(emails, options) {
      for (const email of emails) assertAllowed(email.from.address);
      await assertNotPaused();
      const blocked = await blockReasons(emails.map((e) => e.to));
      const { messageIds } = await inner.sendBatch!(emails.filter((_, i) => !blocked[i]), options);
      let next = 0;
      return {
        messageIds: blocked.map((b) => (b ? null : (messageIds[next++] ?? null))),
        errors: blocked.map((b) => (b ? BLOCKED_MESSAGE[b] : null)),
      };
    },
    close: () => inner.close(),
  };
}
