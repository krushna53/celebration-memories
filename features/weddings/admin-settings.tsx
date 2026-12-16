"use client";

import { useActionState, useState } from "react";
import { PUNJABI_DEMO_SLUG, weddingTextFields } from "@/features/client-access/wedding-fields";
import { weddingThemes } from "@/lib/wedding-themes";
import type { EventRecord } from "@/types/event";
import { saveWeddingSettings } from "./admin-actions";
import { WeddingScheduleEditor } from "./schedule-editor";

const input = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2";

export function WeddingAdminSettings({ event }: { event: Pick<EventRecord, "id" | "slug" | "designConfig" | "updatedAt"> }) {
  const design = event.designConfig ?? {};
  const [theme, setTheme] = useState(design.weddingTheme || (event.slug === PUNJABI_DEMO_SLUG ? "royal" : ""));
  const [result, action, pending] = useActionState(saveWeddingSettings.bind(null, event.id), { message: "" });

  return (
    <form action={action} className="grid gap-4 rounded-xl border border-stone-200 bg-white p-5">
      <h2 className="font-display text-lg">Wedding design and ceremony schedule</h2>
      <input type="hidden" name="version" value={event.updatedAt} />
      <label className="grid gap-1 text-sm">Wedding design
        <select name="weddingTheme" className={input} value={theme} onChange={(change) => setTheme(change.target.value)}>
          <option value="">Existing design</option>
          {weddingThemes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <a className="text-sm underline" href={`/admin/event-settings/wedding-preview?event=${encodeURIComponent(event.id)}&theme=${encodeURIComponent(theme)}`} target="_blank" rel="noreferrer">Preview selected design</a>
      <details>
        <summary className="cursor-pointer">Invitation and guest information</summary>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {weddingTextFields.map((field) => {
            const value = design[field.key] ?? ("fallback" in field ? field.fallback : "");
            return <label key={field.key} className="grid gap-1 text-sm">{field.label}
              {"multiline" in field ? <textarea rows={4} className={input} defaultValue={value} name={field.key} maxLength={3000} />
                : <input className={input} defaultValue={value} name={field.key} maxLength={1000} />}
            </label>;
          })}
        </div>
      </details>
      <details>
        <summary className="cursor-pointer">Ceremony schedule</summary>
        <div className="mt-4"><WeddingScheduleEditor design={design} /></div>
      </details>
      {event.slug === PUNJABI_DEMO_SLUG && <>
        <label className="flex gap-2 text-sm"><input type="checkbox" name="weddingRsvp" defaultChecked={design.weddingRsvp === "true"} /> Show RSVP on the wedding page</label>
        <label className="flex gap-2 text-sm"><input type="checkbox" name="weddingGallery" defaultChecked={design.weddingGallery === "true"} /> Show the gallery on the wedding page</label>
      </>}
      <button className="justify-self-start rounded-lg bg-navy-950 px-4 py-2 text-sm text-white disabled:opacity-60" disabled={pending}>{pending ? "Saving…" : "Save wedding settings"}</button>
      <p role="status" className="text-sm">{result.message}</p>
    </form>
  );
}
