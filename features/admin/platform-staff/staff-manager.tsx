"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserPlus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { STAFF_AREAS, type StaffArea } from "@/lib/platform-staff";
import type { PlatformStaffMember } from "@/services/platform-staff";
import { addPlatformStaffAction, removePlatformStaffAction } from "@/features/admin/platform-staff/actions";

const inputClasses =
  "mt-1.5 w-full rounded-lg border border-navy-950/15 bg-white px-3 py-2.5 text-sm text-navy-950 placeholder:text-navy-700/40 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/30";
const labelClasses = "text-xs font-medium uppercase tracking-[0.15em] text-navy-700/70";

/** Owner-only: appoint and remove event and business admins (/admin/platform-admins). */
export function StaffManager({ staff }: { staff: PlatformStaffMember[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [areas, setAreas] = useState<StaffArea[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function toggle(area: StaffArea) {
    setAreas((current) => (current.includes(area) ? current.filter((a) => a !== area) : [...current, area]));
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await addPlatformStaffAction({ name, email, areas });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setNotice(
        result.data.invited
          ? `We emailed ${email.trim()} a link to set a password.`
          : `${email.trim()} already has a login, so the role works right away. No email was sent.`,
      );
      setName("");
      setEmail("");
      setAreas([]);
      router.refresh();
    });
  }

  function remove(person: PlatformStaffMember, area: StaffArea, label: string) {
    if (!window.confirm(`Remove "${label}" from ${person.email}?`)) return;
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await removePlatformStaffAction(person.id, area);
      if (result.success) router.refresh();
      else setError(result.error);
    });
  }

  return (
    <div className="grid gap-6">
      <form onSubmit={onSubmit} className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-5">
        <h2 className="font-display text-lg text-navy-950">Add an admin</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClasses}>
            Name
            <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClasses} />
          </label>
          <label className={labelClasses}>
            Email
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClasses} />
          </label>
        </div>
        <fieldset>
          <legend className={labelClasses}>Role</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {STAFF_AREAS.map(({ area, label, description }) => (
              <label key={area} className="flex cursor-pointer items-start gap-3 rounded-lg border border-navy-950/15 p-3 text-sm">
                <input type="checkbox" checked={areas.includes(area)} onChange={() => toggle(area)} className="mt-1" />
                <span>
                  <span className="font-medium text-navy-950">{label}</span>
                  <span className="block text-xs text-navy-700/60">{description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}
        {notice ? <p role="status" className="text-sm text-emerald-700">{notice}</p> : null}
        <div>
          <Button type="submit" disabled={pending || areas.length === 0}>
            {pending ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Add admin
          </Button>
        </div>
      </form>

      {staff.length === 0 ? (
        <p className="rounded-xl border border-dashed border-navy-950/15 px-4 py-8 text-center text-sm text-navy-700/60">
          No event or business admins yet.
        </p>
      ) : (
        <ul className="divide-y divide-navy-950/5 rounded-xl border border-navy-950/10 bg-white">
          {staff.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-navy-950">{person.name ?? "—"}</p>
                <p className="truncate text-xs text-navy-700/60">{person.email}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {STAFF_AREAS.filter(({ area }) => person.areas.includes(area)).map(({ area, label }) => (
                  <span key={area} className="inline-flex items-center gap-1 rounded-full bg-navy-950/5 py-1 pl-3 pr-1 text-xs text-navy-700">
                    {label}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => remove(person, area, label)}
                      aria-label={`Remove ${label} from ${person.email}`}
                      className="rounded-full p-1.5 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
