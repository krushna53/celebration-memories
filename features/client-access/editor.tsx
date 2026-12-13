"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { utcIsoToZonedInputValue } from "@/lib/timezone";
import { saveClientEvent } from "./editor-actions";
import { ceremonyFields, eventFields, type ClientEditableEvent } from "./editor-fields";
import { ceremonies, isWeddingCaricature, PUNJABI_TEMPLATE, resolveWeddingOpeningStyle, sealMonogramLimit, weddingCurtainFilms, weddingEnvelopeFilms, weddingThemes, weddingCaricatureOptions, weddingOptions, weddingTextFields } from "./wedding-fields";

const inputClass = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2";
const fieldsetClass = "grid min-w-0 gap-4 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-2 sm:p-6";

function TextField({ label, name, value, type, multiline, required, limit }: {
  label: string; name: string; value?: string | null; type?: string; multiline?: boolean; required?: boolean; limit?: number;
}) {
  return (
    <label className={`grid min-w-0 gap-1 text-sm font-medium ${multiline ? "sm:col-span-2" : ""}`}>
      {label}
      {multiline
        ? <textarea rows={3} name={name} className={inputClass} defaultValue={value ?? ""} maxLength={limit ?? 3000} />
        : <input name={name} className={inputClass} type={type ?? "text"} defaultValue={value ?? ""} required={required} maxLength={limit ?? 1000} />}
    </label>
  );
}

function Toggle({ name, label, value }: { name: string; label: string; value: boolean }) {
  return <label className="flex items-center gap-2 text-sm"><input name={name} type="checkbox" defaultChecked={value} /> {label}</label>;
}

export function ClientEventEditor({ event, curtainAvailable }: { event: ClientEditableEvent; curtainAvailable: boolean }) {
  const [state, dispatch, pending] = useActionState(saveClientEvent.bind(null, event.id), { version: event.updatedAt });
  const wedding = event.templateSlug === PUNJABI_TEMPLATE;
  const design = event.designConfig ?? {};
  const [openingStyle, setOpeningStyle] = useState(() => resolveWeddingOpeningStyle(design.openingStyle, curtainAvailable));
  const preview = `/client-dashboard/events/${event.id}/preview`;

  return (
    <form className="space-y-5" onSubmit={(e) => {
      e.preventDefault();
      const payload = new FormData(e.currentTarget);
      startTransition(() => dispatch(payload));
    }}>
      <fieldset className={fieldsetClass} disabled={pending}>
        <legend className="px-1 text-xl font-semibold">Event details</legend>
        {eventFields.map((field) => (
          <TextField key={field.key} name={field.key} label={field.label} value={event[field.key]}
            required={"required" in field} multiline={"multiline" in field} type={"type" in field ? field.type : undefined} />
        ))}
        <TextField label={`Starts (${event.timezone})`} name="startAt" type="datetime-local"
          value={utcIsoToZonedInputValue(event.startAt, event.timezone)} required />
        <TextField label={`Ends (${event.timezone})`} name="endAt" type="datetime-local"
          value={utcIsoToZonedInputValue(event.endAt, event.timezone)} required />
      </fieldset>
      {wedding && (
        <>
          <fieldset className={fieldsetClass} disabled={pending}>
            <legend className="px-1 text-xl font-semibold">Wedding invitation</legend>
            <label className="grid gap-1 text-sm font-medium">
              Wedding design
              <select name="weddingTheme" className={inputClass} defaultValue={design.weddingTheme || (curtainAvailable ? "royal" : "")}>
                {!curtainAvailable && <option value="">Existing design</option>}
                {weddingThemes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Invitation opening
              <select name="openingStyle" className={inputClass} value={openingStyle}
                onChange={(event) => setOpeningStyle(resolveWeddingOpeningStyle(event.target.value, curtainAvailable))}>
                <option value="none">Go straight to the invitation</option>
                <option value="envelope">Wax-sealed envelope</option>
                <option value="ribbon">Ribbon-tied envelope</option>
              {curtainAvailable && <optgroup label="Envelope films">
                {weddingEnvelopeFilms.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </optgroup>}
                {curtainAvailable && <optgroup label="Curtain films">
                  <option value="curtain">Silk curtain and envelope film</option>
                  {weddingCurtainFilms.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </optgroup>}
              </select>
            </label>
            <label className={openingStyle === "envelope" ? "grid gap-1 text-sm font-medium" : "hidden"}>
              Seal initials or monogram
              <input name="sealMonogram" className={inputClass} defaultValue={design.sealMonogram ?? ""}
                maxLength={sealMonogramLimit} placeholder="Use couple’s initials" />
            </label>
            {curtainAvailable && (
              <label className="grid gap-1 text-sm font-medium">
                Couple artwork
                <select name="coupleCaricature" className={inputClass}
                  defaultValue={isWeddingCaricature(design.coupleCaricature) ? design.coupleCaricature : "theme-default"}>
                  {weddingCaricatureOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            )}
            {weddingTextFields.map((field) => <TextField key={field.key} name={field.key} label={field.label}
              multiline={"multiline" in field} value={design[field.key] || ("fallback" in field ? field.fallback : undefined)} />)}
          </fieldset>
          <fieldset className={fieldsetClass} disabled={pending}>
            <legend className="px-1 text-xl font-semibold">Ceremony schedule</legend>
            {ceremonies.map(([key, label]) => (
              <details key={key} className="rounded-lg border border-stone-200 bg-white p-3 sm:col-span-2">
                <summary className="cursor-pointer font-medium">{design[`${key}Title`] || label}</summary>
                <div className="mt-3 grid gap-3">
                  <Toggle name={`${key}Visible`} label={`Show ${label}`} value={design[`${key}Visible`] !== "false"} />
                  {ceremonyFields.map(([suffix, label]) => <TextField key={suffix} label={label}
                    name={`${key}${suffix}`} value={design[`${key}${suffix}`]} multiline={suffix === "Details"} limit={2000} />)}
                </div>
              </details>
            ))}
          </fieldset>
        </>
      )}
      <fieldset className={fieldsetClass} disabled={pending}>
        <legend className="px-1 text-xl font-semibold">Guest features</legend>
        <Toggle name="publicRsvpEnabled" label="Enable public RSVP" value={event.publicRsvpEnabled} />
        <Toggle name="publicMemoriesEnabled" label="Enable public photo and video uploads" value={event.publicMemoriesEnabled} />
        {wedding && weddingOptions.map(([key, label]) =>
          <Toggle key={key} name={key} label={label} value={design[key] !== "false"} />)}
      </fieldset>
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 border-t border-stone-200 bg-white px-2 py-3">
        <button disabled={pending} className="rounded-lg bg-navy-950 px-4 py-2 text-white disabled:opacity-60">
          {pending ? "Saving…" : "Save changes"}
        </button>
        <Link href={preview} target="_blank" rel="noreferrer" className="text-sm underline">Preview saved event</Link>
        {state.message && <p role="status" className={state.saved ? "text-sm text-green-800" : "text-sm text-red-800"}>{state.message}</p>}
      </div>
    </form>
  );
}
