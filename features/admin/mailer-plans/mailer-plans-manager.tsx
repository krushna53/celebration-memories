"use client";

import { useState, useTransition } from "react";

import type { MailerCompany } from "@/services/mailer/plan-admin";
import { MAILER_PLANS, mailerPlan } from "@/lib/mailer/plans";
import { setMailerPlanAction } from "@/features/admin/mailer-plans/actions";
import { Card, ErrorText, Field, inputClasses, primaryButton } from "@/features/mailer/components/ui";

const n = (value: number) => value.toLocaleString("en-IN");

function PlanSelect({ id, value, onChange, disabled, label }: { id?: string; value: string; onChange: (v: string) => void; disabled?: boolean; label?: string }) {
  return (
    <select id={id} aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={inputClasses}>
      {MAILER_PLANS.map((p) => (
        <option key={p.id} value={p.id}>
          {p.label} — ₹{n(p.priceInr)}
        </option>
      ))}
    </select>
  );
}

export function MailerPlansManager({ companies }: { companies: MailerCompany[] }) {
  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState<string>("team");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save(forEmail: string, nextPlan: string) {
    setError(null);
    setMessage(null);
    start(async () => {
      const result = await setMailerPlanAction(forEmail, nextPlan);
      if (result.success) {
        setMessage(`${forEmail} is on ${mailerPlan(nextPlan).label}.`);
        setEmail("");
      } else setError(result.error);
    });
  }

  return (
    <div className="space-y-5">
      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(email.trim().toLowerCase(), plan);
          }}
          className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end"
        >
          <Field label="Company's account email" htmlFor="mp-email">
            <input id="mp-email" type="email" required className={inputClasses} value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Plan" htmlFor="mp-plan">
            <PlanSelect id="mp-plan" value={plan} onChange={setPlan} />
          </Field>
          <button type="submit" disabled={pending} className={primaryButton}>
            Set plan
          </button>
        </form>
        <div className="mt-3" role="status">
          {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
          <ErrorText>{error}</ErrorText>
        </div>
      </Card>
      <Card>
        {companies.length === 0 ? <p className="text-sm text-navy-700/60">No company uses the Mailer yet.</p> : null}
        <ul className="divide-y divide-navy-950/[0.07]">
          {companies.map((c) => (
            <li key={c.id} className="grid gap-2 py-3 sm:grid-cols-[1fr_160px_200px] sm:items-center">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-navy-950">{c.name ?? c.email}</p>
                <p className="truncate text-xs text-navy-700/60">
                  {c.email}
                  {c.assigned ? "" : " · no plan assigned, treated as Free"}
                </p>
              </div>
              <p className="text-sm text-navy-700/75">
                {n(c.emails)} of {n(mailerPlan(c.plan).emailsPerMonth)} emails
              </p>
              <PlanSelect label={`Plan for ${c.email}`} value={c.plan} disabled={pending} onChange={(v) => save(c.email, v)} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
