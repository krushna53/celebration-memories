"use client";

import { PERMISSION_BASES, type ContactPermissionInput, type PermissionBasis } from "@/types/mailer";
import { Field, inputClasses } from "@/features/mailer/components/ui";

export type PermissionDraft = Omit<ContactPermissionInput, "basis"> & { basis: PermissionBasis | "" };

export const emptyPermission = (): PermissionDraft => ({ basis: "", source: "", date: new Date().toISOString().slice(0, 10) });

/** What's still missing, or null when the record is complete. */
export function permissionProblem(p: PermissionDraft): string | null {
  if (!p.basis) return "Choose why you may email them.";
  if (p.basis === "other" && !p.source.trim()) return "Explain the reason.";
  if (!p.date) return "Add the date.";
  return null;
}

/** Why the company may email someone — kept with the contact as proof. */
export function PermissionFields({ value, onChange, idPrefix }: { value: PermissionDraft; onChange: (v: PermissionDraft) => void; idPrefix: string }) {
  return (
    <fieldset className="grid gap-3 rounded-xl border border-navy-950/10 p-3 sm:grid-cols-2">
      <legend className="px-1 text-xs font-medium text-navy-700/75">Permission to email</legend>
      <Field label="Why may you email them?" htmlFor={`${idPrefix}-basis`} className="sm:col-span-2">
        <select id={`${idPrefix}-basis`} className={inputClasses} value={value.basis} onChange={(e) => onChange({ ...value, basis: e.target.value as PermissionDraft["basis"] })}>
          <option value="">Choose a reason</option>
          {PERMISSION_BASES.map((b) => (
            <option key={b.basis} value={b.basis}>
              {b.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Where did it come from?" hint={value.basis === "other" ? "(required)" : "(optional)"} htmlFor={`${idPrefix}-source`}>
        <input id={`${idPrefix}-source`} className={inputClasses} maxLength={200} placeholder="e.g. Joining form" value={value.source} onChange={(e) => onChange({ ...value, source: e.target.value })} />
      </Field>
      <Field label="Date" htmlFor={`${idPrefix}-date`}>
        <input id={`${idPrefix}-date`} type="date" className={inputClasses} value={value.date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => onChange({ ...value, date: e.target.value })} />
      </Field>
    </fieldset>
  );
}
