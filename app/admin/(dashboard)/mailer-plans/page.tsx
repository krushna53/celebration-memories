import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/services/admin-auth";
import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { sharedSendingReady } from "@/services/mailer-email-config/shared-sending";
import { listMailerCompanies, type MailerCompany } from "@/services/mailer/plan-admin";
import { autopaySwitchedOn } from "@/lib/mailer/autopay";
import { planCheckoutReady, recentPlanPayments } from "@/services/mailer/plan-orders";
import { planLimitsOn } from "@/services/mailer/plan-usage";
import { MailerPlansManager } from "@/features/admin/mailer-plans/mailer-plans-manager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mailer Plans — EveryMoment Admin" };

/** Owner only (not in CLIENT_ALLOWED_PATHS): which Event Mailer plan each company is on. Companies pay online; the owner can also set a plan by hand. */
export default async function MailerPlansPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  if (admin.role !== "owner") redirect("/admin");

  let companies: MailerCompany[] = [];
  let payments: Awaited<ReturnType<typeof recentPlanPayments>> = [];
  let checkout = false;
  let problem: string | null = null;
  if (configuredBackendName() !== "firestore") {
    problem = "Mailer plans need live mode's Firebase store (MAILER_EMAIL_CONFIG_STORE=firestore).";
  } else {
    try {
      [companies, payments, checkout] = await Promise.all([listMailerCompanies(), recentPlanPayments(), planCheckoutReady()]);
    } catch (err) {
      console.error("[mailer] couldn't list companies", { name: (err as Error)?.name });
      problem = "Couldn't load the companies. Check the Firebase settings and try again.";
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl text-navy-950">Mailer Plans</h1>
        <p className="mt-1 text-sm text-navy-700/65">Companies pay for a plan themselves, a month at a time or automatically every month. A plan you set here applies straight away, has no end date, and turns off their automatic payments.</p>
      </div>
      <p className="text-sm text-navy-700/75">
        EveryMoment sending: <strong>{sharedSendingReady() ? "on" : "not set up"}</strong> · Limits for companies using their own email account: <strong>{planLimitsOn() ? "on" : "off"}</strong> · Online payment: <strong>{checkout ? "on" : "not set up"}</strong> · Automatic payments: <strong>{autopaySwitchedOn() ? "on" : "off"}</strong>
      </p>
      {problem ? <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{problem}</p> : <MailerPlansManager companies={companies} payments={payments} />}
    </div>
  );
}
