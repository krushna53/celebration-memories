"use client";

import { useEffect, useState } from "react";
import { CalendarClock, CircleAlert, Download, IndianRupee, Loader2 } from "lucide-react";

import { TRANSACTION_STATUS, transactionsCsv, type PlanAutopay, type PlanTransaction } from "@/lib/mailer/autopay";
import { mailerPlan, planEndsLabel } from "@/lib/mailer/plans";
import { cn } from "@/lib/utils";
import { useMailer } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { Card, EmptyState, ErrorText, primaryButton, secondaryButton, StatCard } from "@/features/mailer/components/ui";

const inr = (value: number) => `₹${value.toLocaleString("en-IN")}`;
const wasPaid = (t: PlanTransaction) => t.status === "paid" || t.status === "review";

const FILTERS = [
  { id: "all", label: "All", keep: () => true },
  { id: "paid", label: "Paid", keep: wasPaid },
  { id: "failed", label: "Not paid", keep: (t: PlanTransaction) => t.status === "failed" || t.status === "unfinished" || t.status === "pending" },
  { id: "auto", label: "Automatic", keep: (t: PlanTransaction) => t.kind === "auto" },
] as const;

const TONE: Record<PlanTransaction["status"], string> = {
  paid: "bg-emerald-50 text-emerald-800",
  review: "bg-amber-50 text-amber-900",
  check: "bg-navy-950/[0.05] text-navy-700",
  failed: "bg-red-50 text-red-800",
  pending: "bg-amber-50 text-amber-900",
  unfinished: "bg-navy-950/[0.05] text-navy-700",
};

function download(rows: PlanTransaction[]) {
  // The first character tells Excel that the file is UTF-8.
  const url = URL.createObjectURL(new Blob(["\ufeff", transactionsCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "everymoment-payments.csv";
  a.click();
  URL.revokeObjectURL(url);
}

/** Payment history (live mode): one-time and automatic payments, including the ones that didn't go through. */
export function PaymentsView() {
  const { run } = useMailer();
  const nav = useMailerNav();
  const [rows, setRows] = useState<PlanTransaction[] | null>(null);
  const [autopay, setAutopay] = useState<PlanAutopay | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void (async () => {
      const [history, usage] = await Promise.all([run((repo) => repo.planTransactions()), run((repo) => repo.planUsage())]);
      if (!current) return;
      if (history.ok) setRows(history.value);
      else setError(history.error);
      if (usage.ok) setAutopay(usage.value?.autopay ?? null);
    })();
    return () => {
      current = false;
    };
  }, [run]);

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!rows) {
    return (
      <p className="flex items-center gap-2 text-sm text-navy-700/60">
        <Loader2 size={16} className="animate-spin" /> Loading your payments...
      </p>
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyState title="No payments yet">
        <p>Payments for your plan appear here.</p>
        <button type="button" onClick={() => nav({ name: "plan" })} className={cn(primaryButton, "mt-4")}>
          See plans
        </button>
      </EmptyState>
    );
  }

  const paid = rows.filter(wasPaid);
  const shown = rows.filter(FILTERS.find((f) => f.id === filter)!.keep);
  const next = autopay?.state === "on" ? autopay.nextChargeAt : null;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={IndianRupee} label="Paid in total" value={inr(paid.reduce((sum, t) => sum + t.amountInr, 0))} note={`${paid.length} payment${paid.length === 1 ? "" : "s"}`} />
        <StatCard icon={CalendarClock} label="Next automatic payment" value={autopay && next ? inr(autopay.amountInr) : "None"} note={next ? planEndsLabel(next) : autopay ? "Paused" : undefined} tone={autopay && !next ? "bad" : "neutral"} />
        <StatCard icon={CircleAlert} label="Failed payments" value={rows.filter((t) => t.status === "failed").length} />
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn("rounded-full border px-3 py-1.5 text-sm", filter === f.id ? "border-gold-500 bg-gold-500/10 font-medium text-navy-950" : "border-navy-950/12 text-navy-700/80 hover:bg-navy-950/[0.03]")}
              >
                {f.label}
              </button>
            ))}
          </div>
          <button type="button" disabled={shown.length === 0} onClick={() => download(shown)} className={secondaryButton}>
            <Download size={15} aria-hidden="true" /> Download CSV
          </button>
        </div>
        {shown.length === 0 ? <p className="mt-4 text-sm text-navy-700/65">Nothing here.</p> : null}
        <ul className="mt-3 divide-y divide-navy-950/[0.07] text-sm">
          {shown.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="font-medium text-navy-950">
                  {mailerPlan(t.plan).label} · {t.kind === "auto" ? "Automatic" : "One-time"}
                </p>
                <p className="text-navy-700/75">
                  {planEndsLabel(t.at)}
                  {t.paidUntil ? ` · paid until ${planEndsLabel(t.paidUntil)}` : ""}
                </p>
                {t.reason ? <p className="text-red-700 [overflow-wrap:anywhere]">{t.reason}</p> : null}
                <p className="text-xs text-navy-700/60 [overflow-wrap:anywhere]">Reference {t.reference}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className={cn("font-medium tabular-nums", wasPaid(t) ? "text-navy-950" : "text-navy-700/60")}>{inr(t.amountInr)}</p>
                <span className={cn("mt-1 inline-block max-w-32 rounded-lg px-2 py-0.5 text-xs font-medium", TONE[t.status])}>{TRANSACTION_STATUS[t.status]}</span>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
