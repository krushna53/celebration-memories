"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

import { DeleteAccountDialog } from "@/features/admin/members/member-list";
import { setPersonRoleAction } from "@/features/admin/people/actions";
import { ASSIGNABLE_ROLES, ROLE_LABELS, type AssignableRole, type PersonRole } from "@/lib/people";
import { cn } from "@/lib/utils";

export interface PersonRow {
  id: string;
  email: string;
  name: string | null;
  roles: PersonRole[];
  labels: string[];
  canDelete: boolean;
  /** Shown when they have no role. */
  note: string | null;
  joined: string;
  isNew: boolean;
  lastSignIn: string | null;
}

const fieldClasses =
  "rounded-lg border border-navy-950/15 bg-white px-3 py-2.5 text-sm text-navy-950 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/30";

/** Owner-only list of every login, with a role filter and role switches (/admin/people). */
export function PeopleTable({ rows }: { rows: PersonRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<PersonRole | "all" | "none">("all");
  const [newOnly, setNewOnly] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PersonRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (newOnly && !row.isNew) return false;
      if (role === "none" ? row.roles.length > 0 || row.note !== null : role !== "all" && !row.roles.includes(role)) return false;
      return !q || [row.email, row.name ?? "", ...row.labels].some((text) => text.toLowerCase().includes(q));
    });
  }, [rows, query, role, newOnly]);

  function change(person: PersonRow, target: AssignableRole, on: boolean) {
    const rule = ASSIGNABLE_ROLES.find((r) => r.role === target)!;
    const note = on ? rule.confirmGive : rule.confirmRemove;
    if (note && !window.confirm(`${on ? "Make" : "Remove"} ${person.email} ${on ? "a" : "as"} ${ROLE_LABELS[target]}?\n\n${note}`)) return;
    setError(null);
    startTransition(async () => {
      const result = await setPersonRoleAction(person.id, target, on);
      if (result.success) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative block w-full sm:max-w-xs">
          <span className="sr-only">Search people</span>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-700/40" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email or event" className={cn(fieldClasses, "w-full pl-9")} />
        </label>
        <label className="flex items-center gap-2 text-sm text-navy-700">
          Role
          <select value={role} onChange={(e) => setRole(e.target.value as typeof role)} className={fieldClasses}>
            <option value="all">Any</option>
            {(Object.entries(ROLE_LABELS) as [PersonRole, string][]).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
            <option value="none">No role yet</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-navy-700">
          <input type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} /> New this week
        </label>
      </div>

      {error ? <p role="alert" className="mt-4 text-sm text-red-600">{error}</p> : null}
      <p className="mt-4 text-xs text-navy-700/60">Showing {visible.length} of {rows.length}, newest first</p>

      <div className="mt-2 overflow-x-auto rounded-xl border border-navy-950/10 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-navy-950/10 bg-ivory-50 text-xs uppercase tracking-[0.12em] text-navy-700/60">
            <tr>
              {["Person", "Roles", "Events / listings", "Joined", "Last login", ""].map((heading) => (
                <th key={heading} scope="col" className="px-4 py-3 font-medium">{heading || <span className="sr-only">Actions</span>}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-950/5">
            {visible.map((row) => (
              <Fragment key={row.id}>
                <tr>
                  <td className="px-4 py-3">
                    <p className="font-medium text-navy-950">
                      {row.name ?? "—"}
                      {row.isNew ? <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-700">New</span> : null}
                    </p>
                    <p className="text-xs text-navy-700/60">{row.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {row.roles.length > 0
                        ? row.roles.map((r) => <span key={r} className="rounded-full bg-navy-950/5 px-2 py-0.5 text-xs text-navy-700">{ROLE_LABELS[r]}</span>)
                        : <span className="text-xs text-navy-700/50">{row.note ?? "No role yet"}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-navy-700">{row.labels.join(", ") || "—"}</td>
                  <td className="px-4 py-3 text-xs text-navy-700/70">{row.joined}</td>
                  <td className="px-4 py-3 text-xs text-navy-700/70">{row.lastSignIn ?? "Never signed in"}</td>
                  <td className="px-4 py-3 text-right">
                    {row.roles.includes("owner") ? null : (
                      <button
                        type="button"
                        aria-expanded={editing === row.id}
                        aria-label={`Edit roles for ${row.email}`}
                        onClick={() => setEditing(editing === row.id ? null : row.id)}
                        className="whitespace-nowrap rounded-full border border-navy-950/15 px-3 py-1.5 text-xs text-navy-950 hover:border-gold-400"
                      >
                        {editing === row.id ? "Close" : "Edit roles"}
                      </button>
                    )}
                  </td>
                </tr>
                {editing === row.id ? (
                  <tr className="bg-ivory-50">
                    <td colSpan={6} className="px-4 py-4">
                      <fieldset disabled={pending} className="grid gap-2 sm:grid-cols-2">
                        <legend className="sr-only">Roles for {row.email}</legend>
                        {ASSIGNABLE_ROLES.map(({ role: target, description }) => (
                          <label key={target} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border border-navy-950/15 bg-white p-3 text-sm", pending && "opacity-60")}>
                            <input type="checkbox" className="mt-1" checked={row.roles.includes(target)} onChange={(e) => change(row, target, e.target.checked)} />
                            <span>
                              <span className="font-medium text-navy-950">{ROLE_LABELS[target]}</span>
                              <span className="block text-xs text-navy-700/60">{description}</span>
                            </span>
                          </label>
                        ))}
                      </fieldset>
                      {row.canDelete ? (
                        <button type="button" onClick={() => setDeleting(row)} className="mt-4 text-xs text-red-600 underline hover:text-red-700">
                          Delete this account permanently
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
            {visible.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-navy-700/50">No one matches.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {deleting ? (
        <DeleteAccountDialog
          member={{ id: deleting.id, email: deleting.email, eventLabel: deleting.labels.join(", ") || null }}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
