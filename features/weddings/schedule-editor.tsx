"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { scheduleFields, weddingSchedule, type PreviewCeremony } from "@/lib/wedding-content";

const input = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2";
const button = "rounded-lg border border-stone-300 px-3 py-1.5 text-sm disabled:opacity-40";

/** `rows` (Event Settings): every ceremony open as a numbered card, with icon buttons to move or remove it. */
export function WeddingScheduleEditor({ design, variant = "details" }: { design: Record<string, string>; variant?: "details" | "rows" }) {
  const [schedule, setSchedule] = useState(() => weddingSchedule(design));

  function move(index: number, direction: number) {
    setSchedule((current) => {
      const next = [...current];
      const [entry] = next.splice(index, 1);
      if (!entry) return current;
      next.splice(index + direction, 0, entry);
      return next;
    });
  }

  function edit(key: string, field: keyof Omit<PreviewCeremony, "key">, value: string) {
    setSchedule((current) => current.map((entry) => entry.key === key ? { ...entry, [field]: value } : entry));
  }

  const add = () => setSchedule((current) => [...current, { key: crypto.randomUUID(), name: "", time: "", venue: "", details: "" }]);

  if (variant === "rows") {
    const field = "w-full rounded-lg border border-navy-950/15 bg-white px-3 py-2.5 text-sm text-navy-950 focus:border-navy-950/40 focus:outline-none focus:ring-2 focus:ring-gold-500/20";
    const caption = "text-[11px] font-semibold uppercase tracking-[0.12em] text-navy-950/70";
    const icon = "inline-flex size-9 items-center justify-center rounded-lg border border-navy-950/15 bg-white text-navy-700 hover:bg-navy-950/5 disabled:opacity-30";
    return (
      <div className="grid gap-3">
        <input type="hidden" name="ceremonySchedule" value={JSON.stringify(schedule)} />
        {schedule.map((entry, index) => (
          <div key={entry.key} className="rounded-xl border border-navy-950/10 bg-ivory-50/60 p-3 sm:p-4">
            {/* Phones: number and buttons on top, fields full width below. From sm: number | fields | buttons. */}
            <div className="grid grid-cols-[auto_1fr] items-start gap-3 sm:grid-cols-[auto_1fr_auto]">
              <span className="mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-gold-500/10 text-xs font-semibold text-gold-600 sm:mt-7">{index + 1}</span>
              <div className="col-span-2 grid min-w-0 gap-3 sm:col-span-1 sm:grid-cols-2 lg:grid-cols-3">
                {scheduleFields.map(([key, label]) => (
                  <label key={key} className={`grid content-start gap-1.5 ${key === "details" ? "sm:col-span-2 lg:col-span-3" : ""}`}>
                    <span className={caption}>{label}</span>
                    {key === "details" ? <textarea rows={3} className={field} maxLength={2000} value={entry[key] ?? ""} onChange={(event) => edit(entry.key, key, event.target.value)} />
                      : <input className={field} maxLength={2000} value={entry[key] ?? ""} onChange={(event) => edit(entry.key, key, event.target.value)} />}
                  </label>
                ))}
              </div>
              <div className="col-start-2 row-start-1 flex shrink-0 justify-end gap-1.5 sm:col-start-3 sm:mt-6">
                <button type="button" className={icon} disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move up" title="Move up"><ChevronUp size={16} /></button>
                <button type="button" className={icon} disabled={index === schedule.length - 1} onClick={() => move(index, 1)} aria-label="Move down" title="Move down"><ChevronDown size={16} /></button>
                <button type="button" className={`${icon} text-red-600 hover:bg-red-50`} onClick={() => setSchedule((current) => current.filter(({ key }) => key !== entry.key))} aria-label="Remove ceremony" title="Remove ceremony"><Trash2 size={15} /></button>
              </div>
            </div>
          </div>
        ))}
        <button type="button" onClick={add} disabled={schedule.length >= 24}
          className="inline-flex items-center gap-1.5 justify-self-start rounded-full border border-navy-950 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-navy-950 hover:text-white disabled:opacity-40">
          <Plus size={15} aria-hidden="true" /> Add ceremony
        </button>
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-3 sm:col-span-2">
      <input type="hidden" name="ceremonySchedule" value={JSON.stringify(schedule)} />
      {schedule.map((entry, index) => (
        <details key={entry.key} className="rounded-lg border border-stone-200 bg-white p-3">
          <summary className="cursor-pointer font-medium">{entry.name || "New ceremony"}</summary>
          <div className="mt-3 grid gap-3">
            {scheduleFields.map(([key, label]) => (
              <label key={key} className="grid gap-1 text-sm">
                {label}
                {key === "details" ? <textarea rows={3} className={input} maxLength={2000} value={entry[key]} onChange={(event) => edit(entry.key, key, event.target.value)} />
                  : <input className={input} maxLength={2000} value={entry[key] ?? ""} onChange={(event) => edit(entry.key, key, event.target.value)} />}
              </label>
            ))}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={index === 0} onClick={() => move(index, -1)}>Move up</button>
              <button type="button" className={button} disabled={index === schedule.length - 1} onClick={() => move(index, 1)}>Move down</button>
              <button type="button" className={button} onClick={() => setSchedule((current) => current.filter(({ key }) => key !== entry.key))}>Remove ceremony</button>
            </div>
          </div>
        </details>
      ))}
      <button type="button" className={`${button} justify-self-start`} disabled={schedule.length >= 24} onClick={add}>Add ceremony</button>
    </div>
  );
}
