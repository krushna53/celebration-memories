import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { releaseUnusedSharedDomains } from "@/services/mailer-email-config/shared-sending";
import { forgetAutopays } from "@/services/mailer/plan-autopay";
import { forgetPayer } from "@/services/mailer/plan-orders";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";

/**
 * Deletes everything the Event Mailer holds for one company (its tenant id
 * is the admin account's id): contacts, campaigns, logs, email settings and
 * their encrypted passwords, LinkedIn / Instagram connections, plan and
 * usage, the shared-sending domain, and uploaded images.
 *
 * Automatic payments are cancelled. Plan payments are kept for the accounts, without the phone number.
 *
 * Throws when something couldn't be deleted, so the caller can stop before
 * removing the account; running it again picks up what's left.
 */

const BUCKET = "avatars";
/** services/mailer/brand-logo.ts and services/mailer/social-card.tsx. Both folders are flat. */
const FOLDERS = ["mailer-brands", "mailer-social"];
const PAGE = 1000;

async function emptyFolder(folder: string): Promise<void> {
  const storage = supabaseAdmin().storage.from(BUCKET);
  for (;;) {
    const { data, error } = await storage.list(folder, { limit: PAGE });
    if (error) throw new Error(error.message);
    const files = (data ?? []).filter((f) => f.id !== null).map((f) => `${folder}/${f.name}`);
    if (files.length === 0) return;
    const removed = await storage.remove(files);
    if (removed.error) throw new Error(removed.error.message);
    // Nothing went although files were listed: stop instead of looping for ever.
    if (!removed.data?.length) throw new Error("files weren't removed");
  }
}

export async function deleteMailerCompany(tenantId: string): Promise<void> {
  try {
    if (configuredBackendName() === "firestore") {
      // Best effort by design: if Resend can't be reached the domain stays reserved (a domain name, no personal data).
      await releaseUnusedSharedDomains(tenantId, []);
      await forgetAutopays(tenantId);
      await forgetPayer(tenantId);
      const company = mailerTenantDoc(tenantId);
      await mailerFirestore().recursiveDelete(company);
    }
    await Promise.all(FOLDERS.map((f) => emptyFolder(`${f}/${tenantId}`)));
  } catch (err) {
    console.error("[mailer] couldn't delete a company's data", { name: (err as Error)?.name });
    throw new Error("Couldn't delete this account's Event Mailer data, so the account was left as it is. Please try again.");
  }
}
