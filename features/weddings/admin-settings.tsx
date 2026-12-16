"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import { ExternalLink, Heart, ImageIcon, ImageUp, Loader2, Trash2 } from "lucide-react";
import { PUNJABI_DEMO_SLUG, weddingTextFields } from "@/features/client-access/wedding-fields";
import { weddingThemes } from "@/lib/wedding-themes";
import type { EventRecord } from "@/types/event";
import { saveWeddingSettings } from "./admin-actions";
import { WeddingScheduleEditor } from "./schedule-editor";

const input = "w-full rounded-lg border border-navy-950/15 bg-white px-3 py-2.5 text-sm text-navy-950 focus:border-navy-950/40 focus:outline-none focus:ring-2 focus:ring-gold-500/20";
const labelText = "text-[11px] font-semibold uppercase tracking-[0.12em] text-navy-950/70";

// Server Actions take at most 1 MB, so a bigger photo is shrunk here first; the server re-checks and stores it as WebP.
const photoSendLimit = 900 * 1024;
const photoTypes = ["image/jpeg", "image/png", "image/webp"];

async function shrinkPhoto(file: File): Promise<Blob> {
  if (file.size <= photoSendLimit) return file;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // WebP keeps a transparent caricature transparent; browsers that can't write WebP fall back to JPEG.
  for (const [type, quality] of [["image/webp", 0.86], ["image/webp", 0.7], ["image/jpeg", 0.82], ["image/jpeg", 0.65]] as const) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    if (blob && blob.type === type && blob.size <= photoSendLimit) return blob;
  }
  throw new Error("Photo too large");
}

/** One numbered, always-open block of the card. */
function Panel({ step, title, children }: { step: number; title: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-navy-950/10 bg-white">
      <header className="flex items-center gap-3 border-b border-navy-950/10 bg-ivory-50 px-4 py-3.5 sm:px-5">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-navy-950 text-xs font-semibold text-white">{String(step).padStart(2, "0")}</span>
        <h3 className="font-display text-lg leading-tight text-navy-950">{title}</h3>
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function WeddingAdminSettings({ event, heroPhotoUrl }: {
  event: Pick<EventRecord, "id" | "slug" | "designConfig" | "updatedAt">;
  /** The hero photo the wedding page shows now (uploaded photo or older image link), if any. */
  heroPhotoUrl: string | null;
}) {
  const design = event.designConfig ?? {};
  const [theme, setTheme] = useState(design.weddingTheme || (event.slug === PUNJABI_DEMO_SLUG ? "royal" : ""));
  // Hero image: a new photo (sent with Save) or a removal, until saved.
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [preparing, setPreparing] = useState(false);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const [result, action, pending] = useActionState(async (state: { message: string }, form: FormData) => {
    if (photo) form.set("heroPhoto", photo.blob, "hero-photo");
    const next = await saveWeddingSettings(event.id, state, form);
    if (next.message === "Wedding settings saved.") {
      setPhoto(null);
      setPhotoRemoved(false);
    }
    return next;
  }, { message: "" });
  const saved = result.message === "Wedding settings saved.";
  const shownPhoto = photo?.url ?? (photoRemoved ? null : heroPhotoUrl);

  async function choosePhoto(file: File) {
    setPhotoError("");
    if (!photoTypes.includes(file.type)) {
      setPhotoError("Choose a JPG, PNG or WebP image.");
      return;
    }
    setPreparing(true);
    try {
      const blob = await shrinkPhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
      setPhotoRemoved(false);
    } catch {
      setPhotoError("That photo couldn’t be used. Try a different JPG, PNG or WebP image.");
    } finally {
      setPreparing(false);
    }
  }

  // Short fields first, then the longer texts, so each grid row lines up.
  const renderField = (field: (typeof weddingTextFields)[number]) => {
    const value = design[field.key] ?? ("fallback" in field ? field.fallback : "");
    return (
      <label key={field.key} className="grid content-start gap-1.5"><span className={labelText}>{field.label}</span>
        {"multiline" in field ? <textarea rows={4} className={input} defaultValue={value} name={field.key} maxLength={3000} />
          : <input className={input} defaultValue={value} name={field.key} maxLength={1000} />}
      </label>
    );
  };

  return (
    <form action={action} className="overflow-hidden rounded-2xl border border-gold-500/30 bg-white shadow-sm ring-4 ring-gold-500/5">
      <input type="hidden" name="version" value={event.updatedAt} />
      <header className="flex items-center gap-4 border-b border-navy-950/10 px-5 py-5 sm:px-6">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-gold-500/10 text-gold-500"><Heart size={22} aria-hidden="true" /></span>
        <h2 className="font-display text-2xl leading-tight text-navy-950">Wedding design and ceremony schedule</h2>
      </header>

      <div className="grid gap-5 bg-ivory-50/40 p-4 sm:p-6">
        <Panel step={1} title="Wedding design">
          <div className="flex flex-wrap items-center gap-3">
            <select name="weddingTheme" aria-label="Wedding design" className={`${input} min-w-56 flex-1`} value={theme} onChange={(change) => setTheme(change.target.value)}>
              <option value="">Existing design</option>
              {weddingThemes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <a href={`/admin/event-settings/wedding-preview?event=${encodeURIComponent(event.id)}&theme=${encodeURIComponent(theme)}`} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-navy-950 px-4 py-2.5 text-sm font-semibold text-navy-950 hover:bg-navy-950 hover:text-white">
              Preview selected design <ExternalLink size={14} aria-hidden="true" />
            </a>
          </div>

          <input type="hidden" name="heroPhotoAction" value={photo ? "replace" : photoRemoved ? "remove" : "keep"} />
          <div className="mt-5 grid gap-4 border-t border-navy-950/10 pt-5 sm:grid-cols-[13rem_1fr] sm:items-center">
            <div className="relative aspect-[3/2] overflow-hidden rounded-lg border border-navy-950/10 bg-ivory-50">
              {shownPhoto ? <Image src={shownPhoto} alt="Hero image" fill unoptimized sizes="13rem" className="object-cover" />
                : <span className="flex size-full items-center justify-center text-navy-700/30"><ImageIcon size={30} aria-hidden="true" /></span>}
            </div>
            <div className="grid content-start gap-2">
              <span className={labelText}>Hero image</span>
              <p className="text-xs text-navy-700/70">
                {photo ? "New photo — it goes on your wedding page when you save."
                  : shownPhoto ? "Shown at the top of your wedding page, beside your names."
                    : "No photo yet — the design’s own couple artwork is shown."}
              </p>
              <div className="flex flex-wrap gap-2">
                <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-navy-950 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-navy-950 hover:text-white ${preparing ? "pointer-events-none opacity-60" : ""}`}>
                  {preparing ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <ImageUp size={15} aria-hidden="true" />}
                  {shownPhoto ? "Change photo" : "Upload photo"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={preparing} onChange={(change) => {
                    const file = change.currentTarget.files?.[0];
                    change.currentTarget.value = "";
                    if (file) void choosePhoto(file);
                  }} />
                </label>
                {shownPhoto && <button type="button" onClick={() => { setPhoto(null); setPhotoRemoved(true); setPhotoError(""); }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">
                  <Trash2 size={15} aria-hidden="true" /> Remove
                </button>}
              </div>
              <p className="text-xs text-navy-700/50">JPG, PNG or WebP.</p>
              {photoError && <p role="alert" className="text-sm text-red-600">{photoError}</p>}
            </div>
          </div>
        </Panel>

        <Panel step={2} title="Invitation and guest information">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {weddingTextFields.filter((field) => !("multiline" in field) && field.key !== "heroImage").map(renderField)}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {weddingTextFields.filter((field) => "multiline" in field).map(renderField)}
          </div>
        </Panel>

        <Panel step={3} title="Ceremony schedule">
          <WeddingScheduleEditor design={design} variant="rows" />
        </Panel>

        {event.slug === PUNJABI_DEMO_SLUG && <div className="grid gap-2 rounded-xl border border-navy-950/10 bg-white p-4 text-sm text-navy-950">
          <label className="flex gap-2"><input type="checkbox" name="weddingRsvp" defaultChecked={design.weddingRsvp === "true"} /> Show RSVP on the wedding page</label>
          <label className="flex gap-2"><input type="checkbox" name="weddingGallery" defaultChecked={design.weddingGallery === "true"} /> Show the gallery on the wedding page</label>
        </div>}
      </div>

      {/* Phones: at the end of the card, never over the last fields. Desktop: stays in view at the bottom. */}
      <footer className="z-20 flex flex-wrap items-center justify-between gap-3 border-t border-navy-950/10 bg-ivory-50/95 px-5 py-4 backdrop-blur sm:px-6 md:sticky md:bottom-0">
        <p role="status" className={`text-sm ${saved ? "text-green-700" : "text-red-600"}`}>{result.message}</p>
        <button className="rounded-full bg-navy-950 px-6 py-3 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60" disabled={pending}>
          {pending ? "Saving…" : "Save wedding settings"}
        </button>
      </footer>
    </form>
  );
}
