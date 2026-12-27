import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/services/admin-auth";
import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { sharedSendingReady } from "@/services/mailer-email-config/shared-sending";
import { listMailerCompanies, type MailerCompany } from "@/services/mailer/plan-admin";
import { planLimitsOn } from "@/services/mailer/plan-usage";
import { MailerPlansManager } from "@/features/admin/mailer-plans/mailer-plans-manager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mailer Plans — EveryMoment Admin" };

/** Owner only (not in CLIENT_ALLOWED_PATHS): which Event Mailer plan each company is on. Plans are assigned by hand — there's no checkout yet. */
export default async function MailerPlansPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  if (admin.role !== "owner") redirect("/admin");

  let companies: MailerCompany[] = [];
  let problem: string | null = null;
  if (configuredBackendName() !== "firestore") {
    problem = "Mailer plans need live mode's Firebase store (MAILER_EMAIL_CONFIG_STORE=firestore).";
  } else {
    try {
      companies = await listMailerCompanies();
    } catch (err) {
      console.error("[mailer] couldn't list companies", { name: (err as Error)?.name });
      problem = "Couldn't load the companies. Check the Firebase settings and try again.";
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl text-navy-950">Mailer Plans</h1>
        <p className="mt-1 text-sm text-navy-700/65">Collect payment first, then set the plan here. It applies straight away.</p>
      </div>
      <p className="text-sm text-navy-700/75">
        EveryMoment sending: <strong>{sharedSendingReady() ? "on" : "not set up"}</strong> · Limits for companies using their own email account: <strong>{planLimitsOn() ? "on" : "off"}</strong>
      </p>
      {problem ? <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{problem}</p> : <MailerPlansManager companies={companies} />}
    </div>
  );
}
