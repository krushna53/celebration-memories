"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { MAILER_PLANS, mailerPlan, planEndsLabel, type MailerPlanId, type MailerPlanUsage } from "@/lib/mailer/plans";
import { MAX_BOUNCE_RATE } from "@/lib/mailer/sending-health";
import { cn } from "@/lib/utils";
import { useMailer } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { AutopayCard } from "@/features/mailer/components/autopay-card";
import { PlanCheckoutDialog } from "@/features/mailer/components/plan-checkout-dialog";
import { Card, ErrorText, primaryButton, secondaryButton } from "@/features/mailer/components/ui";

const UPGRADE_URL = "https://wa.me/919987982969?text=" + encodeURIComponent("Hi, I'd like to change my Event Mailer plan.");
const endsSoon = (iso: string) => Date.parse(iso) - Date.now() < 3 * 86_400_000;
const n = (value: number) => value.toLocaleString("en-IN");

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const percent = Math.min(100, Math.round((used / limit) * 100));
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm">
        <span className="text-navy-700/75">{label}</span>
        <span className="font-medium text-navy-950">
          {n(used)} of {n(limit)}
        </span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)} className="mt-1.5 h-2 overflow-hidden rounded-full bg-navy-950/[0.07]">
        <div className={cn("h-full rounded-full", percent >= 90 ? "bg-red-500" : "bg-gold-500")} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** Shared sending's last 30 days; nothing for companies that don't use it. */
function SharedHealth({ shared }: { shared: MailerPlanUsage["shared"] }) {
  if (!shared.paused && shared.sent === 0) return null;
  const rate = (count: number) => `${((count / Math.max(1, shared.sent)) * 100).toFixed(1)}%`;
  return (
    <Card className={cn(shared.paused && "border-red-200 bg-red-50")}>
      <h2 className="font-medium text-navy-950">EveryMoment sending{shared.paused ? " is paused" : ""}</h2>
      {shared.paused ? (
        <p role="alert" className="mt-1 text-sm text-red-800">
          {shared.paused}
        </p>
      ) : null}
      <p className="mt-2 text-sm text-navy-700/75">
        Last 30 days: {n(shared.sent)} sent, {n(shared.bounced)} bounced ({rate(shared.bounced)}), {n(shared.complained)} marked as spam.
      </p>
      <p className="mt-1 text-xs text-navy-700/60">Sending pauses at {MAX_BOUNCE_RATE * 100}% bounces or repeated spam reports. Bounced addresses go on your do-not-email list.</p>
    </Card>
  );
}

const PAYMENT_MESSAGE = {
  paid: "Payment received — your plan is active.",
  review: "Payment received. We need to check it by hand and will contact you.",
  pending: "Your payment is still being confirmed. Your plan updates by itself once it goes through.",
  expired: "That payment wasn't completed, so nothing was changed.",
} as const;

const AUTOPAY_MESSAGE = {
  on: "Automatic payments are on.",
  pending: "Your approval is still being confirmed. This page updates by itself once it goes through.",
  off: "Automatic payments weren't turned on.",
} as const;

/** Coming back from approving automatic payments (?autopay=…). */
async function autopayResult(run: ReturnType<typeof useMailer>["run"], id: string): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    const r = await run((repo) => repo.checkAutopay(id));
    if (!r.ok) return r.error;
    if (r.value !== "pending" || attempt === 4) return AUTOPAY_MESSAGE[r.value];
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}

/** Coming back from Cashfree (?order=…): asks a few times, since a payment can take a moment to settle. */
async function paymentResult(run: ReturnType<typeof useMailer>["run"], orderId: string): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    const r = await run((repo) => repo.checkPlanPayment(orderId));
    if (!r.ok) return r.error;
    if (r.value !== "pending" || attempt === 4) return PAYMENT_MESSAGE[r.value];
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}

/** Plan & usage (live mode): plans are paid for here, or set by EveryMoment at /admin/mailer-plans. */
export function PlanView() {
  const { run } = useMailer();
  const nav = useMailerNav();
  const [usage, setUsage] = useState<MailerPlanUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payment, setPayment] = useState<string | null>(null);
  /** Goes up to load the plan again. */
  const [version, setVersion] = useState(0);
  const [buying, setBuying] = useState<MailerPlanId | null>(null);

  useEffect(() => {
    let current = true;
    const load = async () => {
      const r = await run((repo) => repo.planUsage());
      if (!current) return;
      if (r.ok) setUsage(r.value);
      else setError(r.error);
    };
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get("order");
    const autopayId = params.get("autopay");
    void (async () => {
      if (orderId || autopayId) {
        setPayment("Checking your payment...");
        const result = await (orderId ? paymentResult(run, orderId) : autopayResult(run, autopayId!));
        if (!current) return;
        setPayment(result);
        window.history.replaceState(null, "", `${window.location.pathname}?view=plan`);
      }
      await load();
    })();
    return () => {
      current = false;
    };
  }, [run, version]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!usage) {
    return (
      <p className="flex items-center gap-2 text-sm text-navy-700/60">
        <Loader2 size={16} className="animate-spin" /> {payment ?? "Loading your plan..."}
      </p>
    );
  }

  const plan = mailerPlan(usage.plan);
  const renews = usage.autopay?.state === "on";
  const shown = MAILER_PLANS.filter((p) => p.onSale || p.id === plan.id);
  return (
    <div className="space-y-5">
      {payment ? (
        <p role="status" className="rounded-xl border border-navy-950/10 bg-white px-4 py-3 text-sm text-navy-950">
          {payment}
        </p>
      ) : null}
      <SharedHealth shared={usage.shared} />
      <Card>
        <h2 className="font-medium text-navy-950">{plan.label} plan</h2>
        {usage.paidUntil ? (
          <p className={cn("mt-1 text-sm", endsSoon(usage.paidUntil) && !renews ? "text-red-700" : "text-navy-700/75")}>
            Paid until {planEndsLabel(usage.paidUntil)}. {renews ? "The next month is paid automatically." : "After that you move to Free, but keep your contacts and campaigns."}
          </p>
        ) : null}
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <Meter label="Contacts" used={usage.contacts} limit={plan.maxContacts} />
          <Meter label="Emails this month" used={usage.emails} limit={plan.emailsPerMonth} />
        </div>
        {!usage.limitsOn ? <p className="mt-3 text-xs text-navy-700/60">For now, only emails sent through EveryMoment sending are limited.</p> : null}
      </Card>
      {usage.autopay ? (
        <AutopayCard
          autopay={usage.autopay}
          paidUntil={usage.paidUntil}
          onStopped={(message) => {
            setPayment(message);
            setVersion((v) => v + 1);
          }}
        />
      ) : null}
      <div className={cn("grid gap-3", shown.length > 3 ? "sm:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3")}>
        {shown.map((p) => (
          <Card key={p.id} className={cn(p.id === plan.id && "border-gold-500")}>
            <h3 className="font-medium text-navy-950">{p.label}</h3>
            <p className="mt-1 text-lg text-navy-950">₹{n(p.priceInr)} / month</p>
            <ul className="mt-2 space-y-1 text-sm text-navy-700/75">
              <li>{n(p.maxContacts)} contacts</li>
              <li>{n(p.emailsPerMonth)} emails a month</li>
              <li>{p.resend === "own" ? "Your own Resend account (paid to Resend)" : "EveryMoment sending included"}</li>
            </ul>
            <p className="mt-3 text-xs font-medium text-gold-600">{p.id === plan.id ? "Your plan" : "\u00a0"}</p>
            {usage.checkout && p.onSale && p.priceInr > 0 ? (
              <button type="button" onClick={() => setBuying(p.id)} className={cn(p.id === plan.id ? secondaryButton : primaryButton, "mt-2 w-full justify-center")}>
                {p.id !== plan.id ? `Choose ${p.label}` : usage.autopayReady && !usage.autopay ? "Add a month or pay automatically" : "Add a month"}
              </button>
            ) : null}
          </Card>
        ))}
      </div>
      <p className="text-xs text-navy-700/60">Prices are for one month. One campaign reaches up to 300 people on every plan.</p>
      {usage.payments.length > 0 ? (
        <Card>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-medium text-navy-950">Latest payments</h2>
            <button type="button" onClick={() => nav({ name: "payments" })} className="text-sm font-medium text-gold-600 underline underline-offset-2">
              Payment history
            </button>
          </div>
          <ul className="mt-2 divide-y divide-navy-950/[0.07] text-sm">
            {usage.payments.slice(0, 3).map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                <span className="text-navy-950">
                  {planEndsLabel(p.paidAt)} · {mailerPlan(p.plan).label} · ₹{n(p.amountInr)}
                </span>
                <span className="text-navy-700/60">{p.paidUntil ? `until ${planEndsLabel(p.paidUntil)}` : "being checked"}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <a href={UPGRADE_URL} target="_blank" rel="noopener noreferrer" className={usage.checkout ? secondaryButton : primaryButton}>
        {usage.checkout ? "Ask about plans" : "Ask to change plan"}
      </a>
      {buying ? <PlanCheckoutDialog planId={buying} usage={usage} onClose={() => setBuying(null)} /> : null}
    </div>
  );
}
