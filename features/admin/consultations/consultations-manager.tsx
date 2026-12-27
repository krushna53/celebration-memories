"use client";

import { useState, useTransition } from "react";

import {
  closeConsultationAction, rescheduleConsultationAction, saveConsultationSettingsAction, type ActionResult,
} from "@/features/admin/consultations/actions";
import { callTimeLabel, CONSULTATION_PLANS } from "@/lib/consultations";
import type { Consultation, ConsultationSettings } from "@/services/consultations";

const button = "rounded-lg border border-navy-950/15 px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-950/5 disabled:opacity-50";
const field = "rounded-lg border border-navy-950/15 bg-white px-3 py-2 text-sm";
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS: Partial<Record<Consultation["status"], string>> = { paid: "Booked", review: "Needs a new time", completed: "Done", cancelled: "Cancelled" };

/** "2027-01-14T11:00" in India time, for a datetime-local field. */
const indiaInput = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3_600_000).toISOString().slice(0, 16);

export function ConsultationsManager({ bookings, settings }: { bookings: Consultation[]; settings: ConsultationSettings }) {
  const [form, setForm] = useState({ ...settings, meetLink: settings.meetLink ?? "" });
  const [newDate, setNewDate] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, startTransition] = useTransition();

  function run(work: () => Promise<ActionResult>, done: string) {
    setMessage(null);
    startTransition(async () => {
      const result = await work();
      setMessage(result.success ? { text: done, error: false } : { text: result.error, error: true });
      if (result.success) setEditing(null);
    });
  }

  const open = bookings.filter((b) => b.status === "paid" || b.status === "review").reverse();
  const closed = bookings.filter((b) => b.status !== "paid" && b.status !== "review");

  return (
    <div className="space-y-8">
      {message ? <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-red-700" : "text-green-700"}`}>{message.text}</p> : null}

      <section aria-labelledby="calls-heading">
        <h2 id="calls-heading" className="font-display text-xl text-navy-950">Booked calls</h2>
        {open.length === 0 ? <p className="mt-2 text-sm text-navy-700">No calls booked yet.</p> : null}
        <ul className="mt-3 grid gap-3">
          {open.map((b) => (
            <li key={b.id} className="rounded-xl border border-navy-950/10 bg-white p-4 text-sm text-navy-950">
              <div className="flex flex-wrap justify-between gap-2">
                <p className="text-base font-semibold">{callTimeLabel(b.starts_at)}</p>
                <p className={b.status === "review" ? "font-semibold text-red-700" : ""}>{STATUS[b.status]}</p>
              </div>
              <p className="mt-1">{CONSULTATION_PLANS[b.plan].name}, {CONSULTATION_PLANS[b.plan].minutes} minutes · ₹{(b.amount_paise / 100).toLocaleString("en-IN")}{b.environment === "sandbox" ? " · test payment" : ""}</p>
              <p className="mt-1 break-words">{b.name} · <a className="underline" href={`mailto:${b.email}`}>{b.email}</a> · <a className="underline" href={`tel:${b.phone}`}>{b.phone}</a></p>
              {b.topic ? <p className="mt-2 whitespace-pre-wrap rounded-lg bg-ivory-50 p-3">{b.topic}</p> : null}
              {b.meet_link ? <a className="mt-2 inline-block underline" href={b.meet_link} target="_blank" rel="noopener noreferrer">{b.meet_link}</a> : <p className="mt-2 text-red-700">No Google Meet link yet. Add one with &ldquo;Change time or link&rdquo;.</p>}
              {editing === b.id ? (
                <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  run(() => rescheduleConsultationAction({ id: b.id, startsAt: String(data.get("startsAt")), meetLink: String(data.get("meetLink")) }), `Saved, and ${b.name} has been emailed.`);
                }}>
                  <label className="grid gap-1">Time (India)<input name="startsAt" type="datetime-local" required defaultValue={indiaInput(b.starts_at)} className={field} /></label>
                  <label className="grid min-w-64 flex-1 gap-1">Google Meet link<input name="meetLink" type="url" defaultValue={b.meet_link ?? settings.meetLink ?? ""} className={field} /></label>
                  <button className={button} disabled={busy}>Save and email them</button>
                  <button type="button" className={button} onClick={() => setEditing(null)}>Close</button>
                </form>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className={button} onClick={() => setEditing(b.id)}>Change time or link</button>
                  <button type="button" className={button} disabled={busy} onClick={() => run(() => closeConsultationAction(b.id, "completed"), "Marked as done.")}>Mark as done</button>
                  <button type="button" className={button} disabled={busy} onClick={() => {
                    if (window.confirm(`Cancel the call with ${b.name}? They aren't emailed, and a refund has to be made in Cashfree.`)) run(() => closeConsultationAction(b.id, "cancelled"), "Cancelled. Make any refund in Cashfree.");
                  }}>Cancel</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="hours-heading">
        <h2 id="hours-heading" className="font-display text-xl text-navy-950">When people can book</h2>
        <form className="mt-3 grid gap-5 rounded-xl border border-navy-950/10 bg-white p-4 text-sm text-navy-950" onSubmit={(e) => {
          e.preventDefault();
          run(() => saveConsultationSettingsAction(form), "Saved.");
        }}>
          <label className="grid gap-1 font-medium">Your Google Meet link
            <input type="url" value={form.meetLink} onChange={(e) => setForm({ ...form, meetLink: e.target.value })} placeholder="https://meet.google.com/abc-defg-hij" className={`${field} font-normal`} />
            <span className="font-normal text-navy-700">Sent to everyone who books. Create it once in Google Meet with &ldquo;Create a meeting for later&rdquo;, and let people in one at a time.</span>
          </label>
          <fieldset>
            <legend className="font-medium">Days</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              {DAY_NAMES.map((name, i) => (
                <label key={name} className="flex items-center gap-2">
                  <input type="checkbox" checked={form.days.includes(i)} onChange={(e) => setForm({ ...form, days: e.target.checked ? [...form.days, i] : form.days.filter((d) => d !== i) })} />{name}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-end gap-4">
            {([["startHour", "From", 0, 23], ["endHour", "Until", 1, 24]] as const).map(([key, label, min, max]) => (
              <label key={key} className="grid gap-1 font-medium">{label}
                <select value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} className={`${field} font-normal`}>
                  {Array.from({ length: max - min + 1 }, (_, i) => i + min).map((hour) => <option key={hour} value={hour}>{`${hour % 12 || 12}:00 ${hour % 24 < 12 ? "am" : "pm"}`}</option>)}
                </select>
              </label>
            ))}
            <p className="pb-2 text-navy-700">India time</p>
          </div>
          <div>
            <p className="font-medium">Days off</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {form.blockedDates.map((date) => (
                <button key={date} type="button" className={button} aria-label={`Remove ${date}`} onClick={() => setForm({ ...form, blockedDates: form.blockedDates.filter((d) => d !== date) })}>{date} ×</button>
              ))}
              <input type="date" aria-label="Day off" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={field} />
              <button type="button" className={button} disabled={!newDate} onClick={() => { setForm({ ...form, blockedDates: [...new Set([...form.blockedDates, newDate])].sort() }); setNewDate(""); }}>Add</button>
            </div>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={form.paused} onChange={(e) => setForm({ ...form, paused: e.target.checked })} />Stop taking new bookings</label>
          <div><button className={button} disabled={busy}>Save</button></div>
        </form>
      </section>

      {closed.length ? (
        <details className="text-sm text-navy-950">
          <summary className="cursor-pointer font-semibold">Earlier calls ({closed.length})</summary>
          <ul className="mt-3 grid gap-2">
            {closed.map((b) => <li key={b.id}>{callTimeLabel(b.starts_at)} · {b.name} · {CONSULTATION_PLANS[b.plan].name} · {STATUS[b.status]}</li>)}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
