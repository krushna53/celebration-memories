import "server-only";

import { companyNameOf } from "@/lib/mailer/company";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isSafeFirestoreId, mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import type { MailerData } from "@/types/mailer";

/** Each document holds a company's whole Mailer data, so read a few at a time. */
const CHUNK = 20;
/** Firestore retries for a minute when unreachable; the account list shouldn't wait for that. */
const TIMEOUT_MS = 10_000;

async function mailerNames(ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const safe = ids.filter(isSafeFirestoreId);
  for (let i = 0; i < safe.length; i += CHUNK) {
    const chunk = safe.slice(i, i + CHUNK);
    const snaps = await mailerFirestore().getAll(...chunk.map((id) => mailerTenantDoc(id).collection("mailer").doc("data")));
    snaps.forEach((snap, n) => {
      const json: unknown = snap.exists ? snap.get("json") : null;
      if (typeof json !== "string") return;
      try {
        const name = companyNameOf(JSON.parse(json) as MailerData);
        if (name) names.set(chunk[n]!, name);
      } catch {
        // One unreadable company doesn't hide the others.
      }
    });
  }
  return names;
}

async function brandNames(ids: string[]): Promise<Map<string, string>> {
  const { data, error } = await supabaseAdmin().from("host_brands").select("user_id, display_name").in("user_id", ids);
  if (error) throw new Error(error.message);
  return new Map((data as { user_id: string; display_name: string }[]).map((row) => [row.user_id, row.display_name]));
}

/**
 * Company names for these accounts: the Event Mailer's Company Profile, else
 * the organiser brand from /admin/branding. Only the name leaves this file.
 * No access check here: callers pass ids they were already allowed to list.
 * `complete` is false when a source couldn't be read (the rest still show).
 */
export async function companyNamesFor(ids: string[]): Promise<{ names: Map<string, string>; complete: boolean }> {
  if (ids.length === 0) return { names: new Map(), complete: true };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), TIMEOUT_MS);
  });
  const [mailer, brands] = await Promise.allSettled([Promise.race([mailerNames(ids), timeout]), brandNames(ids)]);
  clearTimeout(timer);
  for (const result of [mailer, brands]) {
    if (result.status === "rejected") console.error("Company names could not be loaded:", (result.reason as Error)?.message);
  }
  return {
    names: new Map([...(brands.status === "fulfilled" ? brands.value : []), ...(mailer.status === "fulfilled" ? mailer.value : [])]),
    complete: mailer.status === "fulfilled" && brands.status === "fulfilled",
  };
}
