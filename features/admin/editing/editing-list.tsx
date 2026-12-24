"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ExternalLink, Loader2, UserPlus } from "lucide-react";

import {
  addWebsiteSealAction, clearWeddingNameChangeAction, extendEventEditingAction, freezeEventEditingAction, saveEditWindowSettingsAction, setEventFreeUntilAction,
} from "@/features/admin/editing/actions";
import { formatEventDate, formatEventTime } from "@/lib/timezone";
import type { EditWindowEvent, EditWindowSettings } from "@/services/event-edit-window";

const button = "rounded-lg border border-navy-950/15 px-2.5 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-950/5 disabled:opacity-50";
const field = "rounded-lg border border-navy-950/15 px-3 py-2 text-sm";

/**
 * Owner-only (app/admin/(dashboard)/editing): how long customers may edit their published event pages for free,
 * a free period for everyone, and per-event dates. Once a window closes, editing costs the unlock fee.
 */
export function EditingList({ events, settings, seals, unlockPrice }: { events: EditWindowEvent[]; settings: EditWindowSettings; seals: Record<string, { used: number; allowed: number } | null>; unlockPrice: string }) {
  const [form, setForm] = useState({ ...settings, freeFrom: settings.freeFrom ?? "", freeUntil: settings.freeUntil ?? "" });
  const [dates, setDates] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function run(key: string, work: () => Promise<{ success: boolean; error?: string }>, done: string) {
    setBusy(key);
    setMessage(null);
    startTransition(async () => {
      const result = await work();
      setBusy(null);
      setMessage(result.success ? { text: done } : { text: result.error ?? "Something went wrong.", error: true });
    });
  }

  return (
    <div className="space-y-6">
      <form className="grid gap-4 rounded-xl border border-navy-950/10 bg-white p-4 sm:grid-cols-2" onSubmit={(event) => {
        event.preventDefault();
        run("settings", () => saveEditWindowSettingsAction({
          defaultDays: Number(form.defaultDays), unlockDays: Number(form.unlockDays), freeFrom: form.freeFrom || null, freeUntil: form.freeUntil || null,
        }), "Editing settings saved.");
      }}>
        <label className="grid gap-1 text-sm font-medium text-navy-950">Free editing days after publishing
          <input type="number" min={1} max={365} required value={form.defaultDays} className={field}
            onChange={(event) => setForm({ ...form, defaultDays: Number(event.target.value) })} />
        </label>
        <label className="grid gap-1 text-sm font-medium text-navy-950">Days each {unlockPrice} unlock gives
          <input type="number" min={1} max={365} required value={form.unlockDays} className={field}
            onChange={(event) => setForm({ ...form, unlockDays: Number(event.target.value) })} />
        </label>
        <fieldset className="grid gap-2 sm:col-span-2">
          <legend className="text-sm font-medium text-navy-950">Free editing for everyone between these dates (optional)</legend>
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" aria-label="Free period starts" value={form.freeFrom} className={field}
              onChange={(event) => setForm({ ...form, freeFrom: event.target.value })} />
            <span className="text-sm text-navy-700/60">to</span>
            <input type="date" aria-label="Free period ends" value={form.freeUntil} min={form.freeFrom || undefined} className={field}
              onChange={(event) => setForm({ ...form, freeUntil: event.target.value })} />
            {(form.freeFrom || form.freeUntil) && <button type="button" className={button} onClick={() => setForm({ ...form, freeFrom: "", freeUntil: "" })}>Clear</button>}
          </div>
          <p className="text-xs text-navy-700/60">India dates, whole days. Outside this period the normal rules apply: free days after publishing, then {unlockPrice}.</p>
        </fieldset>
        <div><button className={button} disabled={busy === "settings"}>Save settings</button></div>
      </form>

      {message && <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-red-600" : "text-green-700"}`}>{message.text}</p>}

      {events.length === 0 ? <p className="text-sm text-navy-700/60">No customer events have an editing window yet.</p> : (
        <div className="overflow-hidden rounded-xl border border-navy-950/10 bg-white">
          <table className="stack-table w-full text-left text-sm">
            <thead className="bg-navy-950/5 text-xs uppercase tracking-wide text-navy-700/60">
              <tr><th className="px-4 py-3">Event</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Editing</th><th className="px-4 py-3">Change</th></tr>
            </thead>
            <tbody className="divide-y divide-navy-950/5">
              {events.map((item) => {
                const live = item.status === "active";
                const open = live && item.editableUntil !== null && Date.parse(item.editableUntil) > Date.now();
                const until = item.editableUntil && `${formatEventDate(item.editableUntil, item.timezone)}, ${formatEventTime(item.editableUntil, item.timezone)}`;
                return (
                  <tr key={item.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-navy-950">{item.title}</div>
                      <div className="text-xs text-navy-700/60">{item.hostEmail ?? "No host yet"}{item.guidedWedding ? " · wedding design" : ""}</div>
                      {item.guidedWedding && live && <Link href={`/admin/members?event=${item.id}&add=1`}
                        className={`${button} mt-1.5 inline-flex items-center gap-1`}><UserPlus size={13} aria-hidden="true" /> Add user</Link>}
                      {seals[item.id] && <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-navy-700/80">
                        Wax seals used: {seals[item.id]!.used} of {seals[item.id]!.allowed}
                        <button type="button" className={button} disabled={busy === `seal-${item.id}`}
                          onClick={() => run(`seal-${item.id}`, () => addWebsiteSealAction(item.id), `One more seal for ${item.title}.`)}>+1 seal</button>
                      </div>}
                      {item.namesChangedAt && <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-amber-700">
                        Both names changed after publishing
                        <button type="button" className={button} disabled={busy === `ok-${item.id}`}
                          onClick={() => run(`ok-${item.id}`, () => clearWeddingNameChangeAction(item.id), "Marked as reviewed.")}>Mark reviewed</button>
                      </div>}
                    </td>
                    <td data-label="Status" className="px-4 py-3 text-navy-700/80">
                      {live ? <a href={`/events/${item.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">
                        Live <ExternalLink size={12} aria-hidden="true" /></a> : item.paidWedding ? "Paid, not published" : "Draft, unpaid"}
                    </td>
                    <td data-label="Editing" className="px-4 py-3 text-navy-700/80">
                      {!live ? "Open until published" : open ? `Free until ${until}` : until ? `Frozen since ${until}` : "Unlimited"}
                    </td>
                    <td data-label="Change" className="px-4 py-3">
                      {live && item.editableUntil && <div className="flex flex-wrap items-center gap-1.5">
                        <input type="date" aria-label={`Free until date for ${item.title}`} className="rounded-lg border border-navy-950/15 px-2 py-1 text-xs"
                          value={dates[item.id] ?? ""} onChange={(event) => setDates({ ...dates, [item.id]: event.target.value })} />
                        <button type="button" className={button} disabled={!dates[item.id] || busy === `date-${item.id}`}
                          onClick={() => run(`date-${item.id}`, () => setEventFreeUntilAction(item.id, dates[item.id] ?? ""), `${item.title} is free to edit until ${dates[item.id]}.`)}>
                          Set free until</button>
                        {[3, 7].map((add) => <button key={add} type="button" className={button} disabled={busy === `${add}-${item.id}`}
                          onClick={() => run(`${add}-${item.id}`, () => extendEventEditingAction(item.id, add), `Added ${add} days for ${item.title}.`)}>+{add} days</button>)}
                        {open && <button type="button" className={button} disabled={busy === `lock-${item.id}`}
                          onClick={() => run(`lock-${item.id}`, () => freezeEventEditingAction(item.id), `Editing frozen for ${item.title}.`)}>Freeze now</button>}
                        {busy?.endsWith(item.id) && <Loader2 size={14} className="animate-spin" aria-label="Saving" />}
                      </div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
