"use client";

import { useState, useTransition } from "react";

import type { MailerCompany } from "@/services/mailer/plan-admin";
import { MAILER_PLANS, mailerPlan, planEndsLabel, type PlanPayment } from "@/lib/mailer/plans";
import { setMailerPlanAction, setSharedPauseAction, unblockAddressAction } from "@/features/admin/mailer-plans/actions";
import { Card, ErrorText, Field, inputClasses, primaryButton, secondaryButton } from "@/features/mailer/components/ui";

const n = (value: number) => value.toLocaleString("en-IN");

function PlanSelect({ id, value, onChange, disabled, label }: { id?: string; value: string; onChange: (v: string) => void; disabled?: boolean; label?: string }) {
  return (
    <select id={id} aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={inputClasses}>
      {MAILER_PLANS.map((p) => (
        <option key={p.id} value={p.id}>
          {p.label} — ₹{n(p.priceInr)}{p.onSale ? "" : " (off sale)"}
        </option>
      ))}
    </select>
  );
}

export function MailerPlansManager({ companies, payments }: { companies: MailerCompany[]; payments: (PlanPayment & { tenantId: string })[] }) {
  const [email, setEmail] = useState("");
  const [blocked, setBlocked] = useState("");
  const [plan, setPlan] = useState<string>("team");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function act(run: () => Promise<{ success: true } | { success: false; error: string }>, done: string, after?: () => void) {
    setError(null);
    setMessage(null);
    start(async () => {
      const result = await run();
      if (result.success) {
        setMessage(done);
        after?.();
      } else setError(result.error);
    });
  }

  const save = (forEmail: string, nextPlan: string) => act(() => setMailerPlanAction(forEmail, nextPlan), `${forEmail} is on ${mailerPlan(nextPlan).label}.`, () => setEmail(""));

  function changePlan(c: MailerCompany, nextPlan: string) {
    const until = c.paidUntil && Date.parse(c.paidUntil) > Date.now() ? c.paidUntil : null;
    if (until && !window.confirm(`${c.email} paid until ${planEndsLabel(until)}. Setting the plan by hand removes that date, and the plan then never ends.${c.autopay ? " It also turns off their automatic payments." : ""} Continue?`)) return;
    save(c.email, nextPlan);
  }

  function togglePause(c: MailerCompany) {
    const resume = Boolean(c.paused);
    if (resume && !window.confirm(`Resume sending for ${c.email}? Check first that they cleaned their list: too many bounces can stop sending for every company.`)) return;
    act(() => setSharedPauseAction(c.email, !resume), resume ? `${c.email} can send again.` : `${c.email} is paused.`);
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
            <li key={c.id} className="grid gap-2 py-3 sm:grid-cols-[1fr_200px_200px_96px] sm:items-center">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-navy-950">{c.name ?? c.email}</p>
                <p className="truncate text-xs text-navy-700/60">
                  {c.email}
                  {c.paidUntil ? ` · paid until ${planEndsLabel(c.paidUntil)}${c.autopay ? ", pays automatically" : ""}` : c.assigned ? "" : " · no plan assigned, treated as Free"}
                </p>
              </div>
              <div className="text-sm text-navy-700/75">
                <p>
                  {n(c.emails)} of {n(mailerPlan(c.plan).emailsPerMonth)} emails
                </p>
                {c.shared.sent > 0 || c.paused ? (
                  <p className={c.paused ? "text-xs font-medium text-red-700" : "text-xs text-navy-700/60"}>
                    {c.paused ? `Paused (${c.paused.reason === "manual" ? "by you" : c.paused.reason === "bounces" ? "bounces" : "spam reports"}) · ` : ""}
                    {n(c.shared.bounced)} bounced, {n(c.shared.complained)} spam of {n(c.shared.sent)} in 30 days
                  </p>
                ) : null}
              </div>
              <PlanSelect label={`Plan for ${c.email}`} value={c.plan} disabled={pending} onChange={(v) => changePlan(c, v)} />
              <button type="button" disabled={pending} onClick={() => togglePause(c)} className={secondaryButton} aria-label={`${c.paused ? "Resume" : "Pause"} sending for ${c.email}`}>
                {c.paused ? "Resume" : "Pause"}
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {payments.length > 0 ? (
        <Card>
          <h2 className="font-medium text-navy-950">Latest payments</h2>
          <p className="mt-1 text-sm text-navy-700/70">&ldquo;Needs you&rdquo;: paid, but the plan wasn&rsquo;t changed because you had set it by hand or the account was deleted. Set the plan or refund it in Cashfree.</p>
          <ul className="mt-2 divide-y divide-navy-950/[0.07] text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                <span className="min-w-0 text-navy-950 [overflow-wrap:anywhere]">
                  {planEndsLabel(p.paidAt)} · {companies.find((c) => c.id === p.tenantId)?.email ?? "deleted account"} · {mailerPlan(p.plan).label} · ₹{n(p.amountInr)}
                  {p.automatic ? " · automatic" : ""}
                </span>
                <span className={p.status === "review" ? "font-medium text-red-700" : "text-navy-700/60"}>{p.status === "review" ? "Needs you" : `until ${planEndsLabel(p.paidUntil!)}`}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card>
        <h2 className="font-medium text-navy-950">Unblock an address</h2>
        <p className="mt-1 text-sm text-navy-700/70">
          For an address that bounced but works again. Also remove it from the suppression list in Resend, then ask the company to subscribe the contact again.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            act(() => unblockAddressAction(blocked), `${blocked.trim()} is unblocked.`, () => setBlocked(""));
          }}
          className="mt-3 flex max-w-md flex-wrap items-end gap-2"
        >
          <Field label="Email address" htmlFor="mp-unblock" className="min-w-[200px] flex-1">
            <input id="mp-unblock" type="email" required className={inputClasses} value={blocked} onChange={(e) => setBlocked(e.target.value)} />
          </Field>
          <button type="submit" disabled={pending} className={secondaryButton}>
            Unblock
          </button>
        </form>
      </Card>
    </div>
  );
}
