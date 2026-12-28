"use client";

import { useState } from "react";
import { readImage } from "@/features/sacred-garden/lib/image-upload";
import { weddingFileSlots, type WeddingFileSlot } from "@/features/client-access/wedding-fields";
import { NO_WORDS, ownWords, type WeddingWord } from "@/lib/wedding-parts";

/** The wedding editor's fields, for its form and for the panel its pencils open. */
export const control = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm";
export const button = "rounded-lg border border-stone-300 px-3 py-2 text-sm";

type DraftFieldProps = { label: string; value: string; change: (value: string) => void; type?: string; limit?: number; multiline?: boolean; rows?: number };

export function DraftField({ label, value, change, type, limit = 240, multiline, rows = 3 }: DraftFieldProps) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      {multiline
        ? <textarea className={control} rows={rows} value={value} maxLength={limit} onChange={(event) => change(event.target.value)} />
        : <input className={control} value={value} type={type} maxLength={limit} onChange={(event) => change(event.target.value)} />}
    </label>
  );
}

export function DraftSelect({ label, value, options, change }: { label: string; value: string; options: readonly (readonly [string, string])[]; change: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <select className={control} value={value} onChange={(event) => change(event.target.value)}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

export type PickedPhoto = { url: string; name: string; file: File; /** Already in Storage: saving again must not upload it twice. */ stored?: boolean };

/** A video or music file: played from this browser in the preview, uploaded when the invitation is saved. */
export function FileField({ slot, label, on, picked, change }: { slot: WeddingFileSlot; label: string; on: boolean; picked?: PickedPhoto; change: (file: PickedPhoto | null) => void }) {
  const [error, setError] = useState("");
  const { kind, maxMb } = weddingFileSlots[slot];
  function pick(file: File) {
    if (!(kind === "video" ? file.type === "video/mp4" : /^audio\/(mpeg|mp3|mp4|x-m4a|aac|wav|x-wav)$/.test(file.type))) {
      setError(kind === "video" ? "Choose an MP4 video." : "Choose an MP3, M4A, AAC or WAV file.");
      return;
    }
    if (!file.size || file.size > maxMb * 1024 * 1024) {
      setError(`Choose a file under ${maxMb} MB.`);
      return;
    }
    setError("");
    change({ url: URL.createObjectURL(file), name: file.name, file });
  }
  return (
    <div className="grid gap-1 text-sm">
      <label className="grid gap-1 font-medium">
        {label}
        <input className={control} type="file" accept={kind === "video" ? "video/mp4" : "audio/*"} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) pick(file);
          event.currentTarget.value = "";
        }} />
      </label>
      <p className="text-stone-600">{kind === "video" ? "MP4" : "MP3 or M4A"}, up to {maxMb} MB. Use only what you have the right to use.</p>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {(picked || on) && <div className="flex flex-wrap items-center gap-2">
        <span className="break-all">{picked ? picked.name : kind === "video" ? "Video added" : "Music added"}</span>
        <button type="button" className={button} onClick={() => change(null)}>{kind === "video" ? "Remove video" : "Remove music"}</button>
      </div>}
    </div>
  );
}

/** A venue or closing photo: shrunk in the browser, shown in the preview at once, uploaded when the invitation is saved. */
export function PhotoField({ label, on, picked, change }: { label: string; on: boolean; picked?: PickedPhoto; change: (photo: PickedPhoto | null) => void }) {
  const [error, setError] = useState("");
  async function pick(file: File) {
    setError("");
    try {
      const small = await (await fetch(await readImage(file, 1200))).blob();
      change({ url: URL.createObjectURL(small), name: file.name, file: new File([small], "photo.jpg", { type: "image/jpeg" }) });
    } catch {
      setError("This photo could not be read. Try a JPG or PNG.");
    }
  }
  return (
    <div className="grid gap-1 text-sm">
      <label className="grid gap-1 font-medium">
        {label}
        <input className={control} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) void pick(file);
          event.currentTarget.value = "";
        }} />
      </label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {(picked || on) && <div className="flex flex-wrap items-center gap-2">
        <span className="break-all">{picked ? picked.name : "Photo added"}</span>
        <button type="button" className={button} onClick={() => change(null)}>Remove photo</button>
      </div>}
    </div>
  );
}

/** Words of the design. Left as they are, nothing is saved, so a later change of the design still shows. */
export function WordField({ word, saved, shown, change }: { word: WeddingWord; saved: string; /** What the page says now, when the design works it out. */ shown?: string; change: (saved: string) => void }) {
  const design = (word.auto ? shown : word.text) ?? "", [text, setText] = useState(ownWords(word, saved) ?? design);
  function put(next: string) {
    setText(next);
    change(next.trim() === design.trim() ? "" : next.trim() ? next : word.keep || word.auto ? "" : NO_WORDS);
  }
  return (
    <div className="grid content-start gap-1">
      <DraftField label={word.label} value={text} limit={word.long ? 2000 : 240} multiline={word.long} change={put} />
      {saved && <button type="button" className="justify-self-start text-sm underline" onClick={() => { setText(design); change(""); }}>Use the design’s words</button>}
      {word.auto && !text && <p className="text-xs text-stone-600">The design writes this by itself until you add your own words.</p>}
    </div>
  );
}

/** One of the design's pictures, or a ceremony's: shrunk in the browser, shown at once, uploaded when the invitation is saved. */
export function PictureField({ label, art, on, picked, change, remove = "Use the design’s picture" }: { label: string; art?: boolean; on: boolean; picked?: PickedPhoto; change: (photo: PickedPhoto | null) => void; remove?: string }) {
  const [error, setError] = useState("");
  async function pick(file: File) {
    setError("");
    try {
      const small = await (await fetch(await readImage(file, 1600, art))).blob();
      const type = small.type.split(";")[0]!;
      change({ url: URL.createObjectURL(small), name: file.name, file: new File([small], `picture.${type.slice(6)}`, { type }) });
    } catch {
      setError("This picture could not be read. Try a JPG or PNG.");
    }
  }
  return (
    <div className="grid content-start gap-1 text-sm">
      <label className="grid gap-1 font-medium">
        {label}
        <input className={control} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) void pick(file);
          event.currentTarget.value = "";
        }} />
      </label>
      {art && <p className="text-stone-600">A PNG with a see-through background looks best.</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {(picked || on) && <div className="flex flex-wrap items-center gap-2">
        <span className="break-all">{picked ? picked.name : "Your picture is on the page"}</span>
        <button type="button" className={button} onClick={() => change(null)}>{remove}</button>
      </div>}
    </div>
  );
}
