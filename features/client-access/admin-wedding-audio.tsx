"use client";

import { useActionState, useState } from "react";
import { saveWeddingAudio } from "./admin-actions";

export function AdminWeddingAudio({ eventId, initialAudio }: { eventId: string; initialAudio: string }) {
  const [state, action, pending] = useActionState(saveWeddingAudio.bind(null, eventId), {});
  const [mode, setMode] = useState(initialAudio === "off" ? "off" : initialAudio ? "custom" : "original");
  const [audio, setAudio] = useState(initialAudio === "off" ? "" : initialAudio);

  return (
    <form action={action} className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4">
      <h2 className="font-display text-xl">Invitation music</h2>
      <label className="grid gap-1 text-sm">
        Music source
        <select name="mode" className="rounded border p-2" value={mode} onChange={(event) => setMode(event.target.value)}>
          <option value="original">Original wedding track</option>
          <option value="custom">Custom audio link</option>
          <option value="off">No music</option>
        </select>
      </label>
      {mode === "custom" && (
        <label className="grid gap-1 text-sm">
          Audio file URL
          <input name="audio" className="rounded border p-2" type="url" value={audio} required maxLength={2048}
            onChange={(event) => setAudio(event.target.value)} placeholder="https://example.com/wedding.mp3" />
        </label>
      )}
      <button disabled={pending} className="justify-self-start rounded bg-navy-950 px-4 py-2 text-white">
        {pending ? "Saving…" : "Save invitation music"}
      </button>
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
    </form>
  );
}
