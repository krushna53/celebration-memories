import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { mailerPlan, usageMonth, type MailerPlanId } from "@/lib/mailer/plans";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";

/** The owner's list of Mailer companies: every account with Mailer data, email settings or a plan. */

export interface MailerCompany {
  id: string;
  email: string;
  name: string | null;
  plan: MailerPlanId;
  /** False = no plan assigned yet (treated as Free). */
  assigned: boolean;
  emails: number;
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
      const [plan, usage] = await Promise.all([doc.collection("billing").doc("plan").get(), doc.collection("usage").doc(month).get()]);
      const account = accounts.get(ref.id)!;
      return { id: ref.id, email: account.email, name: account.name, plan: mailerPlan(plan.get("plan")).id, assigned: plan.exists, emails: Number(usage.get("emails") ?? 0) };
    }),
  );
  return companies.sort((a, b) => a.email.localeCompare(b.email));
}

/** The host account with this email (only accounts that can use the Mailer). */
export async function findMailerAccount(email: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("admins").select("id, role").ilike("email", email.trim().replace(/[\\%_]/g, "\\$&")).maybeSingle<{ id: string; role: string }>();
  return data && (data.role === "client" || data.role === "owner") ? data.id : null;
}
