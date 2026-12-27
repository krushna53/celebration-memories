import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { currentPlan, usageMonth, type MailerPlanId } from "@/lib/mailer/plans";
import { totalsOf, type SendingPause, type SendingTotals } from "@/lib/mailer/sending-health";
import { sendingHealth } from "@/services/mailer/shared-health";
import { autopayRef } from "@/services/mailer/plan-usage";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";

/** The owner's list of Mailer companies: every account with Mailer data, email settings or a plan. */

export interface MailerCompany {
  id: string;
  email: string;
  name: string | null;
  plan: MailerPlanId;
  /** False = no plan assigned yet (treated as Free). */
  assigned: boolean;
  /** The last paid day, when the company pays online. */
  paidUntil: string | null;
  /** Pays automatically every month. */
  autopay: boolean;
  emails: number;
  /** EveryMoment sending, last 30 days. */
  shared: SendingTotals;
  paused: SendingPause | null;
}

export async function listMailerCompanies(): Promise<MailerCompany[]> {
  const refs = await mailerFirestore().collection("mailerTenants").listDocuments();
  if (refs.length === 0) return [];
  const { data, error } = await supabaseAdmin()
    .from("admins")
    .select("id, email, name")
    .in("id", refs.map((r) => r.id))
    .returns<{ id: string; email: string; name: string | null }[]>();
  if (error) throw new Error("Couldn't load the companies' accounts.");
  const accounts = new Map((data ?? []).map((a) => [a.id, a]));

  const month = usageMonth(Date.now());
  const known = refs.filter((r) => accounts.has(r.id));
  const companies = await Promise.all(
    known.map(async (ref) => {
      const doc = mailerTenantDoc(ref.id);
      const [plan, usage, health, autopay] = await Promise.all([doc.collection("billing").doc("plan").get(), doc.collection("usage").doc(month).get(), sendingHealth(ref.id), autopayRef(ref.id).get()]);
      const account = accounts.get(ref.id)!;
      return { id: ref.id, email: account.email, name: account.name, plan: currentPlan(plan.data(), Date.now()).id, assigned: plan.exists, paidUntil: (plan.get("paidUntil") as string | undefined) ?? null, autopay: autopay.exists, emails: Number(usage.get("emails") ?? 0), shared: totalsOf(health.days), paused: health.paused };
    }),
  );
  return companies.sort((a, b) => Number(Boolean(b.paused)) - Number(Boolean(a.paused)) || a.email.localeCompare(b.email));
}

/** The host account with this email (only accounts that can use the Mailer). */
export async function findMailerAccount(email: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("admins").select("id, role").ilike("email", email.trim().replace(/[\\%_]/g, "\\$&")).maybeSingle<{ id: string; role: string }>();
  return data && (data.role === "client" || data.role === "owner") ? data.id : null;
}
