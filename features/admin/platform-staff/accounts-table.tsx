"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { cn } from "@/lib/utils";

export interface AccountDisplayRow {
  id: string;
  email: string;
  name: string | null;
  /** Null = they haven't saved one. */
  companyName: string | null;
  kinds: string[];
  labels: string[];
  /** Formatted on the server in IST; null = never signed in. */
  lastSignIn: string | null;
  lastSignInRelative: string | null;
  joined: string;
}

interface AccountsTableProps {
  rows: AccountDisplayRow[];
  /** kind → its label; also the filter buttons, in this order. Empty = one kind only, so no Type column. */
  kindLabels: Record<string, string>;
  /** Heading of the event names column; null = no such column. */
  labelsHeading: string | null;
  /** Adds the Company name column. */
  showCompany: boolean;
}

/** Searchable, read-only account list for /admin/companies and /admin/event-accounts. */
export function AccountsTable({ rows, kindLabels, labelsHeading, showCompany }: AccountsTableProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === "never" ? row.lastSignIn : filter !== "all" && !row.kinds.includes(filter)) return false;
      return !q || [row.email, row.name ?? "", row.companyName ?? "", ...(labelsHeading ? row.labels : [])].some((text) => text.toLowerCase().includes(q));
    });
  }, [rows, query, filter, labelsHeading]);

  const filters = [["all", "All"], ...Object.entries(kindLabels), ["never", "Never signed in"]] as [string, string][];

  const showType = Object.keys(kindLabels).length > 0;
  const headings = ["Account", ...(showCompany ? ["Company name"] : []), ...(showType ? ["Type"] : []), ...(labelsHeading ? [labelsHeading] : []), "Last login", "Joined"];

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-xs">
          <span className="sr-only">Search accounts</span>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-700/40" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, company or email"
            className="w-full rounded-lg border border-navy-950/15 bg-white py-2.5 pl-9 pr-3 text-sm text-navy-950 placeholder:text-navy-700/40 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/30"
          />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter accounts">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs",
                filter === value ? "border-navy-950 bg-navy-950 text-ivory-50" : "border-navy-950/15 text-navy-700/80 hover:border-gold-400",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-4 text-xs text-navy-700/60">Showing {visible.length} of {rows.length}</p>

      <div className="mt-2 overflow-x-auto rounded-xl border border-navy-950/10 bg-white">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-navy-950/10 bg-ivory-50 text-xs uppercase tracking-[0.12em] text-navy-700/60">
            <tr>
              {headings.map((heading) => (
                <th key={heading} scope="col" className="px-4 py-3 font-medium">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-950/5">
            {visible.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-3">
                  <p className="font-medium text-navy-950">{row.name ?? "—"}</p>
                  <p className="text-xs text-navy-700/60">{row.email}</p>
                </td>
                {showCompany ? <td className="px-4 py-3 text-navy-950">{row.companyName ?? "—"}</td> : null}
                {showType ? <td className="px-4 py-3 text-xs text-navy-700">{row.kinds.map((kind) => kindLabels[kind] ?? kind).join(", ")}</td> : null}
                {labelsHeading ? <td className="px-4 py-3 text-xs text-navy-700">{row.labels.join(", ") || "—"}</td> : null}
                <td className="px-4 py-3">
                  {row.lastSignIn ? (
                    <>
                      <p className="text-navy-950">{row.lastSignInRelative}</p>
                      <p className="text-xs text-navy-700/60">{row.lastSignIn}</p>
                    </>
                  ) : (
                    <span className="text-xs text-navy-700/50">Never signed in</span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs text-navy-700/70">{row.joined}</td>
              </tr>
            ))}
            {visible.length === 0 ? (
              <tr>
                <td colSpan={headings.length} className="px-4 py-10 text-center text-sm text-navy-700/50">No accounts match.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
