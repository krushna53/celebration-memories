"use client";

import { useMemo } from "react";
import { CalendarPlus, CheckCircle2, UserCheck, UserMinus, Users, UserPlus, UserX } from "lucide-react";

import { useHr } from "@/features/hr/components/hr-provider";
import { addDays, employeeName, employeeStats } from "@/lib/hr/employees";
import { formatMailerDate } from "@/lib/mailer/tokens";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { Card, EmptyState, formatDateTime, primaryButton, secondaryButton, StatCard } from "@/features/mailer/components/ui";

const ACTION_LABELS: Record<string, string> = {
  "employee.created": "Employee added",
  "employee.updated": "Employee updated",
  "employee.status_changed": "Status changed",
  "employees.imported": "Employees imported",
  "settings.updated": "HR settings changed",
};

/** HR Dashboard: real counts from the company's employee rows (lib/hr/employees.ts employeeStats). */
export function HrDashboardView() {
  const { snapshot } = useHr();
  const navigate = useMailerNav();
  const { employees, today, activity } = snapshot;
  const stats = useMemo(() => employeeStats(employees, today), [employees, today]);
  const nameOf = useMemo(() => new Map(employees.map((e) => [e.id, employeeName(e)])), [employees]);
  const joining = useMemo(
    () =>
      employees
        .filter((e) => e.employmentStatus === "active" && e.dateOfJoining >= today && e.dateOfJoining <= addDays(today, 30))
        .sort((a, b) => a.dateOfJoining.localeCompare(b.dateOfJoining)),
    [employees, today],
  );

  if (!employees.length) {
    return (
      <EmptyState title="No employees yet">
        Add your employees one by one or import a CSV — onboarding starts from their joining date.
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" onClick={() => navigate({ name: "hr-employees" })} className={primaryButton}>
            <UserPlus size={16} /> Add employees
          </button>
        </div>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Users} label="Total employees" value={stats.total} note={`${stats.active} active`} />
        <StatCard icon={UserPlus} label="New this month" value={stats.newThisMonth} />
        <StatCard icon={CalendarPlus} label="Joining in 30 days" value={stats.joiningNext30Days} />
        <StatCard icon={UserCheck} label="Onboarding now" value={stats.onboarding} />
        <StatCard icon={CheckCircle2} label="Onboarding completed" value={stats.completed} tone="good" note={stats.completed ? "done" : undefined} />
        <StatCard icon={UserMinus} label="Inactive / withdrawn" value={stats.inactive} />
        <StatCard
          icon={UserX}
          label="No reporting manager"
          value={stats.withoutManager}
          tone={stats.withoutManager ? "bad" : "neutral"}
          note={stats.withoutManager ? "assign" : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium text-navy-950">Joining in the next 30 days</h2>
            <button type="button" onClick={() => navigate({ name: "hr-employees" })} className={secondaryButton}>
              All employees
            </button>
          </div>
          {joining.length ? (
            <ul className="mt-3 divide-y divide-navy-950/5">
              {joining.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate text-navy-950">{employeeName(e)}</p>
                    <p className="truncate text-xs text-navy-700/60">
                      {[e.designation, e.department].filter(Boolean).join(" · ") || "—"}
                      {e.reportingManagerId ? ` · reports to ${nameOf.get(e.reportingManagerId) ?? "—"}` : " · no manager yet"}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-navy-700/75">{e.dateOfJoining === today ? "Today" : formatMailerDate(e.dateOfJoining)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-navy-700/60">Nobody is joining in the next 30 days.</p>
          )}
        </Card>

        <Card>
          <h2 className="font-medium text-navy-950">Active employees by department</h2>
          <ul className="mt-3 space-y-2">
            {stats.departments.map((d) => (
              <li key={d.name} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-navy-950">{d.name}</span>
                  <span className="tabular-nums text-navy-700/70">{d.count}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-navy-950/[0.05]">
                  <div className="h-1.5 rounded-full bg-gold-500" style={{ width: `${Math.max(4, (d.count / Math.max(1, stats.active)) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <h2 className="font-medium text-navy-950">Recent HR activity</h2>
        {activity.length ? (
          <ul className="mt-3 divide-y divide-navy-950/5 text-sm">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-navy-950">
                  {ACTION_LABELS[a.action] ?? a.action}
                  {a.employeeId && nameOf.get(a.employeeId) ? <span className="text-navy-700/70"> — {nameOf.get(a.employeeId)}</span> : null}
                  {a.action === "employees.imported" ? (
                    <span className="text-navy-700/70">
                      {" "}
                      — {String(a.details.created ?? 0)} added, {String(a.details.updated ?? 0)} updated
                    </span>
                  ) : null}
                </span>
                <span className="text-xs text-navy-700/55">{formatDateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-navy-700/60">Nothing yet.</p>
        )}
      </Card>
    </div>
  );
}
