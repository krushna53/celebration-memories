"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { MAILER_PLANS, mailerPlan, type MailerPlanUsage } from "@/lib/mailer/plans";
import { cn } from "@/lib/utils";
import { useMailer } from "@/features/mailer/mailer-provider";
import { Card, ErrorText, primaryButton } from "@/features/mailer/components/ui";

const UPGRADE_URL = "https://wa.me/919987982969?text=" + encodeURIComponent("Hi, I'd like to change my Event Mailer plan.");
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

/** Plan & usage (live mode): read-only — plans are changed by EveryMoment at /admin/mailer-plans. */
export function PlanView() {
  const { run } = useMailer();
  const [usage, setUsage] = useState<MailerPlanUsage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    run((repo) => repo.planUsage()).then((r) => {
      if (!current) return;
      if (r.ok) setUsage(r.value);
      else setError(r.error);
    });
    return () => {
      current = false;
    };
  }, [run]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!usage) {
    return (
      <p className="flex items-center gap-2 text-sm text-navy-700/60">
        <Loader2 size={16} className="animate-spin" /> Loading your plan...
      </p>
    );
  }

  const plan = mailerPlan(usage.plan);
  return (
    <div className="space-y-5">
      <Card>
        <h2 className="font-medium text-navy-950">{plan.label} plan</h2>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <Meter label="Contacts" used={usage.contacts} limit={plan.maxContacts} />
          <Meter label="Emails this month" used={usage.emails} limit={plan.emailsPerMonth} />
        </div>
        {!usage.limitsOn ? <p className="mt-3 text-xs text-navy-700/60">For now, only emails sent through EveryMoment sending are limited.</p> : null}
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {MAILER_PLANS.map((p) => (
          <Card key={p.id} className={cn(p.id === plan.id && "border-gold-500")}>
            <h3 className="font-medium text-navy-950">{p.label}</h3>
            <p className="mt-1 text-lg text-navy-950">₹{n(p.priceInr)} / month</p>
            <ul className="mt-2 space-y-1 text-sm text-navy-700/75">
              <li>{n(p.maxContacts)} contacts</li>
              <li>{n(p.emailsPerMonth)} emails a month</li>
              <li>{p.resend === "own" ? "Your own Resend account (paid to Resend)" : "EveryMoment sending included"}</li>
            </ul>
            {p.id === plan.id ? <p className="mt-3 text-xs font-medium text-gold-600">Your plan</p> : null}
          </Card>
        ))}
      </div>
      <a href={UPGRADE_URL} target="_blank" rel="noopener noreferrer" className={primaryButton}>
        Ask to change plan
      </a>
    </div>
  );
}
