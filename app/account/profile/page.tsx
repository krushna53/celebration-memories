import Link from "next/link";
import type { Metadata } from "next";

import { SiteShell } from "@/components/layout/site-shell";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { AccountSignIn } from "@/features/account/account-sign-in";
import { MailerCheckoutForm, MailerPaymentStatusButton } from "@/features/account/mailer-billing-controls";
import {
  MAILER_PLANS,
  MAILER_PLAN_IDS,
  POPULAR_MAILER_PLAN,
  RENEW_WARNING_DAYS,
  formatRupees,
  isMailerPlan,
  type MailerEntitlement,
} from "@/lib/mailer/plans";
import { getMailerEntitlement, reconcileMailerOrder, type MailerSubscriptionOrder } from "@/services/mailer/subscription";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My profile & plan | EveryMoment", robots: { index: false, follow: false } };

const NAV = [
  { href: "/email-campaigns", label: "Email Campaigns" },
  { href: "/admin/mailer", label: "Mailer dashboard" },
  { href: "/account/profile", label: "My profile" },
  { href: "/contact", label: "Contact" },
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
}

/**
 * Profile + Event Mailer plan: who's signed in, the current plan and when it
 * ends, this month's email usage, Renew / Upgrade (Cashfree, one month per
 * payment) and the payment history. Cashfree returns here with ?order=.
 */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ plan?: string; order?: string }> }) {
  const params = await searchParams;
  const chosen = isMailerPlan(params.plan) ? params.plan : null;
  const client = await supabaseServer();
  const {
    data: { user },
  } = await client.auth.getUser();
  const signedIn = !!user && !user.is_anonymous && !!user.email_confirmed_at;

  if (!signedIn) {
    const next = `/account/profile${chosen ? `?plan=${chosen}` : ""}`;
    return (
      <SiteShell honoreeName="EveryMoment" showLogin navLinks={NAV}>
        <div className="mx-auto max-w-4xl space-y-6 px-4 pb-24 pt-28 text-navy-950">
          <h1 className="font-display text-3xl">My profile & plan</h1>
          <AccountSignIn next={next} intro="Sign in to see your Event Mailer plan, renew it, or upgrade." sentMessage="Check your email for a sign-in link." />
          <p className="text-sm">
            New here?{" "}
            <Link href="/signup?role=business_owner" className="font-medium text-gold-600 underline">
              Create a Business Owner account
            </Link>{" "}
            — every new account starts with a free trial.
          </p>
        </div>
      </SiteShell>
    );
  }

  let message = "";
  if (params.order && /^[0-9a-f-]{36}$/.test(params.order)) {
    try {
      const status = await reconcileMailerOrder(params.order, user.id);
      message =
        status === "paid"
          ? "Payment confirmed — your plan has been renewed."
          : status === "expired"
            ? "This checkout expired. You can start a new payment below."
            : "Payment isn't confirmed yet. Use Check payment status below before paying again.";
    } catch {
      message = "We couldn't confirm that payment yet. Use Check payment status below, or contact support with your payment reference.";
    }
  }

  const admin = await supabaseAdmin().from("admins").select("role,name").eq("id", user.id).maybeSingle<{ role: string; name: string | null }>();
  const isMailerAccount = !!admin.data;
  const entitlement = isMailerAccount ? await getMailerEntitlement(user.id) : null;
  const orders = isMailerAccount
    ? await client.from("mailer_subscription_orders").select("*").order("created_at", { ascending: false }).limit(50)
    : null;
  const payments = (orders?.data ?? []) as MailerSubscriptionOrder[];
  const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string };
  const displayName = admin.data?.name || meta.full_name || meta.name || user.email || "";

  return (
    <SiteShell honoreeName="EveryMoment" showLogin navLinks={NAV}>
      <div className="mx-auto max-w-5xl space-y-8 px-4 pb-24 pt-28 text-navy-950">
        <h1 className="font-display text-3xl">My profile & plan</h1>

        {message ? (
          <p role="status" className="rounded-xl border border-gold-300 bg-gold-100/50 p-4">
            {message}
          </p>
        ) : null}

        <section className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-navy-950/10 bg-white p-6">
            <h2 className="font-display text-xl">Profile</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-navy-700/70">Name</dt>
                <dd className="font-medium">{displayName}</dd>
              </div>
              <div>
                <dt className="text-navy-700/70">Email</dt>
                <dd className="break-all font-medium">{user.email}</dd>
              </div>
              <div>
                <dt className="text-navy-700/70">Account</dt>
                <dd className="font-medium">{admin.data?.role === "owner" ? "Platform owner" : isMailerAccount ? "Business Owner" : "Event Owner"}</dd>
              </div>
            </dl>
            {isMailerAccount ? (
              <Link href="/admin/mailer" className="mt-5 inline-block text-sm font-medium text-gold-600 underline">
                Open the Event Mailer
              </Link>
            ) : null}
          </div>

          {entitlement ? <PlanCard ent={entitlement} /> : <NotMailerCard />}
        </section>

        {isMailerAccount && entitlement?.state !== "unlimited" ? (
          <>
            {chosen ? <MailerCheckoutForm plan={chosen} renewing={entitlement?.plan === chosen && entitlement.state !== "trial"} /> : null}

            <section aria-labelledby="plans-heading">
              <h2 id="plans-heading" className="font-display text-2xl">
                {entitlement?.state === "expired" ? "Renew your plan" : "Plans"}
              </h2>
              <p className="mt-1 text-sm text-navy-700">
                Each payment adds 30 days. Paying before your plan ends adds the 30 days after the days you have left.
              </p>
              <div className="mt-5 grid gap-5 md:grid-cols-3">
                {MAILER_PLAN_IDS.map((id) => {
                  const p = MAILER_PLANS[id];
                  const current = entitlement?.plan === id && entitlement.state === "active";
                  const label = current ? "Renew" : entitlement?.state === "active" ? `Switch to ${p.name}` : `Choose ${p.name}`;
                  return (
                    <div
                      key={id}
                      className={`relative rounded-2xl bg-white p-6 ${id === POPULAR_MAILER_PLAN ? "border-2 border-gold-500" : "border border-navy-950/10"}`}
                    >
                      {current ? (
                        <span className="absolute -top-3 left-5 rounded-full bg-navy-950 px-3 py-0.5 text-xs font-semibold text-ivory-50">Your plan</span>
                      ) : id === POPULAR_MAILER_PLAN ? (
                        <span className="absolute -top-3 left-5 rounded-full bg-gold-500 px-3 py-0.5 text-xs font-semibold text-white">Most Popular</span>
                      ) : null}
                      <h3 className="font-display text-xl">{p.name}</h3>
                      <p className="mt-1">
                        <span className="text-2xl font-bold">{formatRupees(p.amountPaise)}</span> <span className="text-navy-700/70">/month</span>
                      </p>
                      <ul className="mt-4 space-y-1.5 text-sm text-navy-800">
                        {p.features.map((f) => (
                          <li key={f}>✓ {f}</li>
                        ))}
                      </ul>
                      <Link
                        href={`/account/profile?plan=${id}#checkout`}
                        className={`mt-5 inline-flex w-full items-center justify-center rounded-full px-5 py-2.5 text-sm font-semibold ${
                          current || id === POPULAR_MAILER_PLAN ? "bg-gold-500 text-white" : "border border-gold-600 text-gold-600"
                        }`}
                      >
                        {label}
                      </Link>
                    </div>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="payments-heading" className="space-y-3">
              <h2 id="payments-heading" className="font-display text-2xl">
                Payment history
              </h2>
              {payments.length === 0 ? <p className="text-sm text-navy-700">No payments yet.</p> : null}
              {payments.map((o) => (
                <article key={o.id} className="rounded-xl border border-navy-950/10 bg-white p-4 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <p className="font-semibold">
                      {MAILER_PLANS[o.plan]?.name ?? o.plan} · 1 month · {formatRupees(o.amount_paise)}
                    </p>
                    <p className={o.status === "paid" ? "text-emerald-700" : o.status === "expired" ? "text-navy-700/60" : "text-gold-600"}>
                      {o.status === "paid" ? "Paid" : o.status === "expired" ? "Expired" : "Awaiting payment"}
                    </p>
                  </div>
                  <p className="mt-1 text-navy-700/80">
                    {formatDate(o.created_at)}
                    {o.period_start && o.period_end ? ` · Covers ${formatDate(o.period_start)} – ${formatDate(o.period_end)}` : ""}
                    {o.environment === "sandbox" ? " · Test payment" : ""}
                  </p>
                  <p className="mt-1 break-all text-xs text-navy-700/60">Reference: {o.id}</p>
                  {o.status === "pending" ? <MailerPaymentStatusButton id={o.id} /> : null}
                </article>
              ))}
            </section>
          </>
        ) : null}

        <p className="text-sm">
          <Link href="/contact" className="underline">
            Contact support
          </Link>{" "}
          for refunds, GST invoices or billing help.
        </p>
      </div>
    </SiteShell>
  );
}

function PlanCard({ ent }: { ent: MailerEntitlement }) {
  if (ent.state === "unlimited") {
    return (
      <div className="rounded-2xl border border-navy-950/10 bg-white p-6">
        <h2 className="font-display text-xl">Event Mailer plan</h2>
        <p className="mt-3 text-sm">Platform owner account — no plan or limits needed.</p>
      </div>
    );
  }
  const plan = ent.plan ? MAILER_PLANS[ent.plan] : null;
  const cap = ent.limits?.emailsPerMonth ?? 0;
  const pct = cap ? Math.min(100, Math.round((ent.emailsThisMonth / cap) * 100)) : 0;
  const ending = ent.state !== "expired" && (ent.daysLeft ?? 99) <= RENEW_WARNING_DAYS;
  const badge =
    ent.state === "trial"
      ? ["Free trial", "bg-gold-100 text-gold-600"]
      : ent.state === "active"
        ? ["Active", "bg-emerald-50 text-emerald-700"]
        : ["Ended", "bg-red-50 text-red-700"];

  return (
    <div className={`rounded-2xl bg-white p-6 ${ent.state === "expired" || ending ? "border-2 border-gold-500" : "border border-navy-950/10"}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl">Event Mailer plan</h2>
        <span className={`rounded-full px-3 py-0.5 text-xs font-semibold ${badge[1]}`}>{badge[0]}</span>
      </div>
      <p className="mt-3 text-2xl font-bold">{ent.state === "trial" ? `${plan?.name ?? "Starter"} (trial)` : (plan?.name ?? "No plan")}</p>
      {ent.periodEnd ? (
        <p className="mt-1 text-sm text-navy-700">
          {ent.state === "expired" ? `Ended on ${formatDate(ent.periodEnd)}` : `Valid till ${formatDate(ent.periodEnd)} · ${ent.daysLeft} day${ent.daysLeft === 1 ? "" : "s"} left`}
        </p>
      ) : null}
      {cap ? (
        <div className="mt-4">
          <div className="flex justify-between text-sm">
            <span>Emails this month</span>
            <span className="font-medium">
              {ent.emailsThisMonth.toLocaleString("en-IN")} / {cap.toLocaleString("en-IN")}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-navy-950/10">
            <div className={`h-full rounded-full ${pct >= 90 ? "bg-red-500" : "bg-gold-500"}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs text-navy-700/70">
            Up to {ent.limits!.contacts.toLocaleString("en-IN")} contacts · {ent.limits!.socialAccounts} social account
            {ent.limits!.socialAccounts === 1 ? "" : "s"}
          </p>
        </div>
      ) : null}
      {ent.state === "expired" || ending || ent.state === "trial" ? (
        <Link
          href={`/account/profile?plan=${ent.state === "active" && ent.plan ? ent.plan : POPULAR_MAILER_PLAN}#checkout`}
          className="mt-5 inline-flex rounded-full bg-gold-500 px-5 py-2.5 text-sm font-semibold text-white"
        >
          {ent.state === "trial" ? "Choose a plan" : "Renew now"}
        </Link>
      ) : null}
    </div>
  );
}

function NotMailerCard() {
  return (
    <div className="rounded-2xl border border-navy-950/10 bg-white p-6">
      <h2 className="font-display text-xl">Event Mailer</h2>
      <p className="mt-3 text-sm">
        Bulk emails, social posts and automatic birthday wishes for your team. It needs a Business Owner account.
      </p>
      <Link href="/email-campaigns" className="mt-4 inline-block text-sm font-medium text-gold-600 underline">
        See plans
      </Link>
    </div>
  );
}
