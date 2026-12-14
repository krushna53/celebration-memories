"use client";

import { useState } from "react";
import { scheduleFields, weddingSchedule, type PreviewCeremony } from "@/lib/wedding-content";

const input = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2";
const button = "rounded-lg border border-stone-300 px-3 py-1.5 text-sm disabled:opacity-40";

export function WeddingScheduleEditor({ design }: { design: Record<string, string> }) {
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
      <button type="button" className={`${button} justify-self-start`} disabled={schedule.length >= 24} onClick={() => setSchedule((current) => [
        ...current, { key: crypto.randomUUID(), name: "", time: "", venue: "", details: "" },
      ])}>Add ceremony</button>
    </div>
  );
}
