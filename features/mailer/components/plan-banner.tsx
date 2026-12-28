"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { mailerPlanAction } from "@/features/mailer/actions";
import { MAILER_PLANS, RENEW_WARNING_DAYS, type MailerEntitlement } from "@/lib/mailer/plans";
import { cn } from "@/lib/utils";

/**
 * Live mode only: a strip at the top of the Mailer while on the free trial,
 * when the plan ends within RENEW_WARNING_DAYS, has ended, or this month's
 * emails are nearly used up. Links to Plan & Billing (/account/profile).
 */
export function PlanBanner() {
  const [ent, setEnt] = useState<MailerEntitlement | null>(null);
  useEffect(() => {
    let alive = true;
    void mailerPlanAction()
      .then((e) => alive && setEnt(e))
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);

  if (!ent || ent.state === "unlimited") return null;
  const cap = ent.limits?.emailsPerMonth ?? 0;
  const nearlyFull = cap > 0 && ent.emailsThisMonth >= cap * 0.9;
  const ending = ent.state === "active" && (ent.daysLeft ?? 99) <= RENEW_WARNING_DAYS;
  if (ent.state === "active" && !ending && !nearlyFull) return null;

  const name = ent.plan ? MAILER_PLANS[ent.plan].name : "";
  const days = `${ent.daysLeft} day${ent.daysLeft === 1 ? "" : "s"}`;
  const text =
    ent.state === "expired"
      ? "Your Event Mailer plan has ended — emails and posts are paused until you renew."
      : ent.state === "trial"
        ? `Free trial — ${days} left. Choose a plan to keep sending after it ends.`
        : ending
          ? `Your ${name} plan ends in ${days}. Renew now so nothing stops.`
          : `You've used ${ent.emailsThisMonth.toLocaleString("en-IN")} of ${cap.toLocaleString("en-IN")} emails this month.`;
  const urgent = ent.state === "expired" || ending || nearlyFull;

  return (
    <div
      role="status"
      className={cn(
        "mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
        urgent ? "border-gold-500 bg-gold-100/60 text-navy-950" : "border-navy-600/15 bg-navy-600/5 text-navy-950",
      )}
    >
      <p>{text}</p>
      <Link href="/account/profile#plans-heading" className="shrink-0 rounded-full bg-gold-500 px-4 py-1.5 text-sm font-semibold text-white hover:brightness-110">
        {ent.state === "trial" ? "See plans" : nearlyFull && ent.state === "active" && !ending ? "Upgrade" : "Renew now"}
      </Link>
    </div>
  );
}
