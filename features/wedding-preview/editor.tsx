"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { afterOpeningOptions, appearanceFields, closingLayoutOptions, dateFormatOptions, eventPreviewFields, invitationPreviewFields, openingStartOptions, themes, weddingDesignHas, type PreviewDraft } from "./model";
import { readImage } from "@/features/sacred-garden/lib/image-upload";
import { sealMonogramLimit, weddingEnvelopeFilms, weddingCurtainFilms, weddingCaricatureOptions, weddingFileSlots, weddingMediaSlots, weddingPhotoSlots, weddingSectionText, type WeddingFileSlot, type WeddingMediaSlot } from "@/features/client-access/wedding-fields";

import { scheduleFields } from "@/lib/wedding-content";
import { VenueAutocomplete } from "@/components/forms/venue-autocomplete";
import { placeFullAddress } from "@/lib/place-search";
import { weddingDesignSlugFor, weddingDesignsHref } from "@/features/weddings/preview-catalog";
import { weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";
import { AdminTourController, type TourStep } from "@/features/admin/tour/admin-tour-controller";
import { EditCountdown } from "@/features/weddings/edit-countdown";
import { saveGuidedWeddingEdits } from "@/features/weddings/guided-actions";
import { readStoredWeddingDraft, saveWeddingDraft, saveWeddingDraftForLater, storeWeddingDraft, weddingDraftForm } from "./draft-storage";
import { shareWeddingPreview } from "./actions";
import { attachWeddingFile, requestWeddingFileUpload } from "@/features/weddings/media-actions";
import { supabaseBrowser } from "@/lib/supabase/client";

const control = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm";
const button = "rounded-lg border border-stone-300 px-3 py-2 text-sm";
/** The editor's walkthrough: where each part of the invitation is filled in. Shown once per browser. */
function editorTour(own: OwnInvitation | undefined): TourStep[] {
  const checkout = needsPayment(own);
  return [
    { href: "design", title: "Choose your design", description: "Pick one of the wedding designs. The preview on the right updates as you change anything." },
    { href: "opening", title: "Opening animation", description: "How guests first see your invitation: curtains, an envelope or a wax seal. Changing it replays it in the preview." },
    { href: "artwork", title: "Couple artwork", description: "Keep the design's illustration, or upload your own caricature or photo." },
    { href: "details", title: "Your wedding details", description: "Start here: the bride's and groom's names, both families, the invitation line, hashtag, venue and the wedding date and time." },
    { href: "schedule", title: "Ceremony schedule", description: "Open this to add each function (Mehendi, Sangeet, Baraat, Reception…) with its time, venue and a note. Reorder or remove the ones you don't need." },
    { href: "preview", title: "Live preview", description: "Exactly what your guests will see. Switch between desktop and mobile, or replay the opening." },
    own && !checkout
      ? { href: "save", title: own.live ? "Publish your changes" : "Save your changes", description: own.live ? "Your changes go live on your invitation straight away." : "Saves everything to your account." }
      : { href: "save", title: "Pay and publish", description: own
        ? "When it looks right, pay to choose your web address and publish. Not ready yet? Save draft keeps your work in your account."
        : "When it looks right, pay to publish. You'll sign in, choose your web address and share it on WhatsApp. Your edits are kept. Not ready yet? Save draft keeps them in your account." },
  ];
}

/** Not paid for yet (the demo, or their own unpaid draft): offer Pay and "Save draft". */
function needsPayment(own: OwnInvitation | undefined) {
  return !own || (!own.live && !own.paid);
}

const tourSeenKey = "em-wedding-editor-tour-seen";
function readTourSeen() {
  try {
    return window.localStorage.getItem(tourSeenKey) === "1";
  } catch {
    return false;
  }
}
function markEditorTourSeen() {
  try {
    window.localStorage.setItem(tourSeenKey, "1");
  } catch {}
}

type DraftFieldProps = { label: string; value: string; change: (value: string) => void; type?: string; limit?: number; multiline?: boolean; rows?: number };

function DraftField({ label, value, change, type, limit = 240, multiline, rows = 3 }: DraftFieldProps) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      {multiline
        ? <textarea className={control} rows={rows} value={value} maxLength={limit} onChange={(event) => change(event.target.value)} />
        : <input className={control} value={value} type={type} maxLength={limit} onChange={(event) => change(event.target.value)} />}
    </label>
  );
}

function DraftSelect({ label, value, options, change }: { label: string; value: string; options: readonly (readonly [string, string])[]; change: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <select className={control} value={value} onChange={(event) => change(event.target.value)}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

type PickedPhoto = { url: string; name: string; file: File; /** Already in Storage: saving again must not upload it twice. */ stored?: boolean };

/** A video or music file: played from this browser in the preview, uploaded when the invitation is saved. */
function FileField({ slot, label, on, picked, change }: { slot: WeddingFileSlot; label: string; on: boolean; picked?: PickedPhoto; change: (file: PickedPhoto | null) => void }) {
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
function PhotoField({ label, on, picked, change }: { label: string; on: boolean; picked?: PickedPhoto; change: (photo: PickedPhoto | null) => void }) {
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

/** Editing the couple's own saved invitation (app/account/weddings/[id]/edit) instead of the demo. */
interface OwnInvitation { eventId: string; live: boolean; paid: boolean; editableUntil: string | null; timezone: string; rsvpQuestions: string; accountHref: string }

export function WeddingPreviewEditor({ path, initial, original, requested = {}, own }: {
  path: string;
  initial: PreviewDraft;
  original: PreviewDraft;
  /** Design choices named in the URL (a design card's "Edit design"), applied over a remembered draft. */
  requested?: Record<string, string>;
  own?: OwnInvitation;
}) {
  const [draft, setDraft] = useState(initial);
  const [artwork, setArtwork] = useState<{ url: string; name: string; file: File }>();
  const [artworkError, setArtworkError] = useState("");
  useEffect(() => () => {
    if (artwork) URL.revokeObjectURL(artwork.url);
  }, [artwork]);
  function chooseArtwork(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      setArtworkError("Choose a JPG, PNG, or WebP image up to 5 MB.");
      return;
    }
    setArtworkError("");
    setArtwork({ url: URL.createObjectURL(file), name: file.name, file });
  }
  const [photos, setPhotos] = useState<Partial<Record<WeddingMediaSlot, PickedPhoto>>>({});
  /** After the invitation itself is saved: each new video or music file goes straight to Storage and onto the invitation. */
  async function uploadFiles() {
    for (const slot of Object.keys(weddingFileSlots) as WeddingFileSlot[]) {
      const picked = photos[slot];
      if (!picked || picked.stored) continue;
      setUploading(`Uploading ${picked.name}…`);
      const signed = await requestWeddingFileUpload(own?.eventId ?? null, slot, picked.file.type, picked.file.size);
      if (!signed.success) throw new Error(`Your details are saved, but ${picked.name} was not added: ${signed.error}`);
      const { bucket, path, token, contentType } = signed.data;
      const { error } = await supabaseBrowser().storage.from(bucket).uploadToSignedUrl(path, token, new Blob([picked.file], { type: contentType }));
      if (error) throw new Error(`Your details are saved, but ${picked.name} did not finish uploading. Save again to retry.`);
      const attached = await attachWeddingFile(own?.eventId ?? null, slot, path);
      if (!attached.success) throw new Error(`Your details are saved, but ${picked.name} was not added: ${attached.error}`);
      setPhotos((current) => current[slot] === picked ? { ...current, [slot]: { ...picked, stored: true } } : current);
    }
    setUploading("");
  }
  const [uploading, setUploading] = useState("");
  function changePhoto(slot: WeddingMediaSlot, photo: PickedPhoto | null) {
    const before = photos[slot];
    if (before) URL.revokeObjectURL(before.url);
    setPhotos((current) => ({ ...current, [slot]: photo ?? undefined }));
    const snapshot = { ...draft, fields: { ...draft.fields, [slot]: photo ? "on" : "" } };
    setDraft(snapshot);
    // A new opening video plays in the preview straight away, like choosing another opening.
    if (photo && slot.startsWith("openingVideo")) playOpening(snapshot);
  }
  const has = weddingDesignHas(draft.fields.weddingTheme);
  const [saving, setSaving] = useState<"" | "primary" | "draft">("");
  /** Which button row (top or bottom) the last save came from, so its message shows beside it. */
  const [savedFrom, setSavedFrom] = useState<"top" | "bottom">("top");
  const [saveError, setSaveError] = useState("");
  const [rsvpQuestions, setRsvpQuestions] = useState(own?.rsvpQuestions ?? "");
  const [saved, setSaved] = useState("");
  const [restored, setRestored] = useState(false);
  const [tourUnseen] = useState(() => typeof window !== "undefined" && !readTourSeen());
  const tourSteps = useMemo(() => editorTour(own), [own]);
  useEffect(() => {
    let first = draft;
    // Their own invitation loads from the server, not this browser's demo draft.
    if (!own) {
      const stored = readStoredWeddingDraft();
      if (stored) {
        // Files picked before a reload are gone from this browser, so they have to be picked again.
        const files = Object.fromEntries(weddingMediaSlots.map((slot) => [slot, original.fields[slot] ?? ""]));
        first = { ...stored.draft, fields: { ...stored.draft.fields, ...files, ...requested } };
        setDraft(first);
        setRsvpQuestions(stored.rsvpQuestions);
      }
      setRestored(true);
    }
    // Greet them with the invitation's opening, the way guests will first see it.
    if (first.fields.openingStyle !== "none") setOpeningPreview({ draft: first, run: 1 });
    // Only on first load: later changes to `requested` come from this page's own state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (restored) storeWeddingDraft({ draft, rsvpQuestions });
  }, [restored, draft, rsvpQuestions]);
  const priceLabel = weddingPublicationPriceLabelFor(weddingDesignSlugFor(draft.fields.weddingTheme, draft.fields.openingStyle));
  const checkout = needsPayment(own);
  /** "primary" is Pay (or Save/Publish changes once paid for); "draft" saves without heading to payment. */
  async function save(mode: "primary" | "draft", from: "top" | "bottom") {
    setSaving(mode);
    setSavedFrom(from);
    setSaveError("");
    setSaved("");
    const input = { draft, rsvpQuestions, artwork: artwork?.file, keepArtwork: draft.fields.coupleCaricature !== "none",
      photos: Object.fromEntries(weddingPhotoSlots.flatMap((slot) => photos[slot] ? [[slot, photos[slot].file]] : [])) };
    try {
      if (own) {
        const result = await saveGuidedWeddingEdits(own.eventId, weddingDraftForm(input));
        if (!result.success) throw new Error(result.error);
        await uploadFiles();
        // Pay on their unpaid draft: everything is saved, continue to the account page's checkout.
        if (checkout && mode === "primary") {
          window.location.assign(own.accountHref);
          return;
        }
        setSaved(mode === "draft" ? "Draft saved." : own.live ? "Saved. Your changes are live." : "Saved.");
        setSaving("");
        return;
      }
      if (mode === "draft") {
        const result = await saveWeddingDraftForLater(input);
        await uploadFiles();
        if (result.signedIn) {
          setSaved("Draft saved to your account.");
          setSaving("");
          return;
        }
        window.location.assign(result.next);
        return;
      }
      const next = await saveWeddingDraft(input);
      await uploadFiles();
      window.location.assign(next);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save the invitation.");
      setUploading("");
      setSaving("");
    }
  }
  const primaryLabel = own && !checkout ? (own.live ? "Publish changes" : "Save changes") : `Pay ${priceLabel}`;
  const saveHelp = own
    ? checkout ? "Save a draft any time. Pay when you're ready to choose your web address and publish."
      : own.live ? "Changes go live on your invitation straight away." : "Your changes are saved to your account."
    : "Save your edits and continue to sign-in.";
  function saveButtons(from: "top" | "bottom") {
    return <>
      <button type="button" className="rounded-lg bg-[#70252b] px-4 py-2 font-semibold text-white disabled:opacity-50"
        disabled={Boolean(saving)} onClick={() => save("primary", from)}>
        {saving === "primary" ? "Saving invitation…" : primaryLabel}
      </button>
      {checkout && <button type="button" className="rounded-lg border border-[#70252b] bg-white px-4 py-2 font-semibold text-[#70252b] disabled:opacity-50"
        disabled={Boolean(saving)} onClick={() => save("draft", from)}>
        {saving === "draft" ? "Saving draft…" : "Save draft"}
      </button>}
    </>;
  }
  function saveMessages(from: "top" | "bottom") {
    if (savedFrom !== from || (!saveError && !saved && !uploading)) return null;
    return <div className={from === "top" ? "mt-2" : undefined}>
      {uploading && <p role="status" className="text-sm text-stone-700">{uploading} Keep this page open.</p>}
      {saveError && <p role="alert" className="text-sm text-red-800">{saveError}</p>}
      {saved && <p role="status" className="text-sm text-green-800">{saved}</p>}
    </div>;
  }
  const [mobile, setMobile] = useState(false);
  const [sharing, startSharing] = useTransition();
  const [shareResult, setShareResult] = useState<{ url?: string; error?: string; draft: PreviewDraft }>();
  // The preview reloads the whole invitation, so refresh it once typing pauses rather than on every keystroke.
  const [settled, setSettled] = useState(draft);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(draft), 600);
    return () => clearTimeout(timer);
  }, [draft]);
  const previewPanel = useRef<HTMLElement>(null);
  const [openingPreview, setOpeningPreview] = useState<{ draft: PreviewDraft; run: number }>();
  const activeOpening = openingPreview?.draft === draft ? openingPreview : undefined;
  function draftChanges(snapshot: PreviewDraft) {
    const changes: Record<string, string> = {};
    for (const [key, value] of Object.entries(snapshot.fields)) {
      if (value !== original.fields[key]) changes[key] = value;
    }
    if (JSON.stringify(snapshot.schedule) !== JSON.stringify(original.schedule)) changes.schedule = JSON.stringify(snapshot.schedule);
    return changes;
  }

  const localArtwork: Record<string, string> = {
    ...(artwork ? { artwork: artwork.url } : {}),
    ...Object.fromEntries(weddingMediaSlots.flatMap((slot) => photos[slot] ? [[`${slot}Local`, photos[slot].url]] : [])),
  };
  const localPhotos = Boolean(artwork) || weddingMediaSlots.some((slot) => photos[slot]);
  const fullUrl = `${path}?${new URLSearchParams({ ...draftChanges(draft), ...localArtwork, view: "invitation" })}`;
  const previewUrl = `${path}?${new URLSearchParams({
    ...draftChanges(activeOpening ? draft : settled),
    ...localArtwork,
    view: activeOpening ? "inline-opening" : "inline",
    ...(activeOpening ? { run: String(activeOpening.run) } : {}),
  })}`;
  const share = shareResult?.draft === draft ? shareResult : undefined;

  function createShareLink() {
    startSharing(async () => {
      try {
        const result = await shareWeddingPreview({ ...draft.fields, schedule: JSON.stringify(draft.schedule) });
        setShareResult(result.token
          ? { draft, url: new URL(`${path}?share=${result.token}`, window.location.origin).href }
          : { draft, error: result.error });
      } catch {
        setShareResult({ draft, error: "A share link could not be created. Try again." });
      }
    });
  }

  function playOpening(snapshot: PreviewDraft) {
    if (snapshot.fields.openingStyle === "none") return;
    setOpeningPreview((previous) => ({ draft: snapshot, run: (previous?.run ?? 0) + 1 }));
    if (window.matchMedia("(max-width: 1023px)").matches) {
      previewPanel.current?.scrollIntoView({ block: "start" });
    }
  }

  function changeOpening(value: string) {
    const snapshot = { ...draft, fields: { ...draft.fields, openingStyle: value } };
    setDraft(snapshot);
    playOpening(snapshot);
  }

  function update(key: string, value: string) {
    setDraft((current) => ({ ...current, fields: { ...current.fields, [key]: value } }));
  }

  function move(from: number, to: number) {
    setDraft((current) => {
      const schedule = [...current.schedule];
      const [item] = schedule.splice(from, 1);
      if (!item || to < 0 || to >= current.schedule.length) return current;
      schedule.splice(to, 0, item);
      return { ...current, schedule };
    });
  }

  function changeCeremony(id: string, property: (typeof scheduleFields)[number][0], value: string) {
    setDraft((current) => ({
      ...current,
      schedule: current.schedule.map((item) => item.key === id ? { ...item, [property]: value } : item),
    }));
  }

  return (
    <main className="mx-auto max-w-[100rem] px-4 py-8 text-stone-900">
      <h1 className="font-display text-3xl">{own ? "Edit your invitation" : "Wedding invitation preview editor"}</h1>
      <p className="mt-2 text-sm text-stone-600">{own
        ? "Check every detail: names, families, date, venue and the ceremony schedule."
        : "Try different designs and opening styles. Edits here apply to your preview."}</p>
      {own
        ? <a className="mt-3 inline-block text-sm underline" href={own.accountHref}>Back to your invitation</a>
        : <a className="mt-3 inline-block text-sm underline" href={weddingDesignsHref}>See ten wedding design previews</a>}
      {own?.live && own.editableUntil && <div className="mt-3 max-w-2xl">
        <EditCountdown until={own.editableUntil} timezone={own.timezone} />
      </div>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div data-tour-id="save" className="flex flex-wrap gap-2">{saveButtons("top")}</div>
        <span className="text-sm text-stone-600">{saveHelp}</span>
        <AdminTourController steps={tourSteps} autoStart={tourUnseen} onSeen={markEditorTourSeen} scrollBlock="center"
          triggerClassName="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-700 hover:bg-stone-100" />
      </div>
      {saveMessages("top")}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(19rem,1fr)_minmax(0,2.5fr)]">
        <section className="grid gap-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
          <h2 className="text-lg font-semibold">Opening and artwork</h2>
          <label data-tour-id="opening" className="grid gap-1 text-sm font-medium">
            Invitation opening
            <select className={control} value={draft.fields.openingStyle} onChange={(event) => changeOpening(event.target.value)}>
              <optgroup label="Curtain films">
                <option value="curtain">Silk curtain and envelope film</option>
                {weddingCurtainFilms.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </optgroup>
              <option value="envelope">Wax-sealed envelope</option>
              <option value="ribbon">Ribbon-tied envelope</option>
              <optgroup label="Envelope films">
                {weddingEnvelopeFilms.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </optgroup>
              <option value="none">Go straight to the invitation</option>
            </select>
          </label>
          {draft.fields.openingStyle === "envelope" && <DraftField label="Wax seal initials" value={draft.fields.sealMonogram ?? ""} limit={sealMonogramLimit}
            change={(value) => update("sealMonogram", value)} />}
          {has.openingControls && draft.fields.openingStyle !== "none" && <>
            <FileField slot="openingVideo" label="Your own opening video, upright for phones (optional, plays instead of the opening above)" on={draft.fields.openingVideo === "on"} picked={photos.openingVideo} change={(file) => changePhoto("openingVideo", file)} />
            <FileField slot="openingVideoWide" label="Wide opening video for computers (optional)" on={draft.fields.openingVideoWide === "on"} picked={photos.openingVideoWide} change={(file) => changePhoto("openingVideoWide", file)} />
            <DraftSelect label="How it opens" value={draft.fields.openingStart ?? ""} options={openingStartOptions} change={(value) => update("openingStart", value)} />
            <DraftSelect label="After it opens" value={draft.fields.afterOpening ?? ""} options={afterOpeningOptions} change={(value) => update("afterOpening", value)} />
          </>}
          {has.music && (draft.fields.openingStyle !== "none" || !has.openingControls) && <DraftSelect label="Background music" value={draft.fields.invitationAudio ?? ""} change={(value) => update("invitationAudio", value)}
            options={[["", "The design’s music"], ["off", "No music"], ...(original.fields.invitationAudio && original.fields.invitationAudio !== "off" ? [[original.fields.invitationAudio, "Your music"] as const] : [])]} />}
          {has.openingControls && draft.fields.openingStyle !== "none" && draft.fields.invitationAudio !== "off"
            && <FileField slot="ownMusic" label="Your own music (optional)" on={draft.fields.ownMusic === "on"} picked={photos.ownMusic} change={(file) => changePhoto("ownMusic", file)} />}
          <label data-tour-id="artwork" className="grid gap-1 text-sm font-medium">
            Couple artwork
            <select className={control} value={artwork ? "custom" : draft.fields.coupleCaricature} onChange={(event) => {
              if (event.target.value === "custom") return;
              setArtwork(undefined);
              update("coupleCaricature", event.target.value);
            }}>
              {artwork && <option value="custom">Custom caricature</option>}
              {weddingCaricatureOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Upload custom caricature
            <input className={control} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) chooseArtwork(file);
              event.currentTarget.value = "";
            }} />
          </label>
          {artworkError && <p role="alert" className="text-sm text-red-800">{artworkError}</p>}
          {artwork && <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="break-all">{artwork.name}</span>
            <button type="button" className={button} onClick={() => setArtwork(undefined)}>Remove custom artwork</button>
            <p className="basis-full text-stone-600">Custom artwork is visible in this browser while the editor is open. Choose a built-in option to share a link.</p>
          </div>}
          <a href={fullUrl} target="_blank" rel="noreferrer" className="text-sm underline">Preview the opening</a>
          <DraftField label="Custom RSVP questions, one per line" value={rsvpQuestions} limit={800} multiline change={setRsvpQuestions} />
          <h2 className="text-lg font-semibold">Design</h2>
          <label data-tour-id="design" className="grid gap-1 text-sm font-medium">
            Wedding design
            <select value={draft.fields.weddingTheme} className={control} onChange={(event) => update("weddingTheme", event.target.value)}>
              {themes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {appearanceFields.map(([key, label, options]) => (
            <label key={key} className="grid gap-1 text-sm font-medium">
              {label}
              <select className={control} value={draft.fields[key]} onChange={(event) => update(key, event.target.value)}>
                {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          ))}
          <details open className="rounded-lg border border-stone-200 p-3">
            <summary data-tour-id="details" className="cursor-pointer font-medium">Wedding information</summary>
            <div className="mt-4 grid gap-3">
              {invitationPreviewFields.map(([key, label]) => <DraftField key={key} label={label} value={draft.fields[key] ?? ""}
                change={(value) => update(key, value)} limit={["gift", "closing", "accommodation", "travel", "coupleStory", "heroImage"].includes(key) ? 2000 : 240} multiline={["gift", "closing", "accommodation", "travel", "coupleStory"].includes(key)} />)}
              <div className="grid gap-1">
                <p className="text-sm font-medium">Find the wedding venue</p>
                <VenueAutocomplete inputClassName={control} onSelect={(place) => setDraft((current) => ({
                  ...current, fields: { ...current.fields, venueName: place.name, venueAddress: placeFullAddress(place) },
                }))} />
              </div>
              {eventPreviewFields.map(([key, label]) => <DraftField key={key} label={label} value={draft.fields[key] ?? ""}
                change={(value) => update(key, value)} limit={2000} multiline={key === "wishMessage" || key === "dressCode"} rows={key === "wishMessage" ? 7 : 3} />)}
              <DraftField label="Map search or Google Maps link (optional, if the address opens the wrong place)" value={draft.fields.venueMap ?? ""} limit={500} change={(value) => update("venueMap", value)} />
              <PhotoField label="Venue photo (optional)" on={draft.fields.venuePhoto === "on"} picked={photos.venuePhoto} change={(photo) => changePhoto("venuePhoto", photo)} />
              {has.closingPhoto && <PhotoField label="Closing photo at the end of the page (optional)" on={draft.fields.closingPhoto === "on"} picked={photos.closingPhoto} change={(photo) => changePhoto("closingPhoto", photo)} />}
              {has.closingPhoto && <FileField slot="closingVideo" label="Closing video at the end of the page (optional)" on={draft.fields.closingVideo === "on"} picked={photos.closingVideo} change={(file) => changePhoto("closingVideo", file)} />}
              {has.closingPhoto && (draft.fields.closingPhoto === "on" || draft.fields.closingVideo === "on")
                && <DraftSelect label="Closing photo and video style" value={draft.fields.closingLayout ?? ""} options={closingLayoutOptions} change={(value) => update("closingLayout", value)} />}
              <DraftField label="Wedding date and time" type="datetime-local" value={draft.fields.startAt ?? ""} change={(value) => update("startAt", value)} />
              {has.coverDate && <DraftSelect label="Date format" value={draft.fields.dateFormat ?? ""} options={dateFormatOptions} change={(value) => update("dateFormat", value)} />}
              {has.coverDate && <DraftField label="Date on the cover in your own words (optional, e.g. 23rd–24th Nov 2026)" value={draft.fields.coverDate ?? ""} limit={120} change={(value) => update("coverDate", value)} />}
            </div>
          </details>
          <details className="rounded-lg border border-stone-200 p-3">
            <summary className="cursor-pointer font-medium">Headings and button labels</summary>
            <div className="mt-4 grid gap-3">
              {weddingSectionText.map(({ key, label }) => (
                <DraftField key={key} label={label} value={draft.fields[key] ?? ""} change={(value) => update(key, value)} />
              ))}
            </div>
          </details>
          <details className="rounded-lg border border-stone-200 p-3">
            <summary data-tour-id="schedule" className="cursor-pointer font-medium">Ceremony schedule</summary>
            {draft.schedule.map((item, index) => (
              <fieldset key={item.key} className="mt-4 grid gap-2 rounded border border-stone-200 p-2">
                <legend className="font-medium">{item.name || "New ceremony"}</legend>
                {scheduleFields.map(([key, label]) => <DraftField key={key} label={label} value={item[key] ?? ""} limit={2000}
                  change={(value) => changeCeremony(item.key, key, value)} multiline={key === "details"} />)}
                <div className="flex flex-wrap gap-1">
                  <button className={button} type="button" aria-label={`Move ${item.name || "ceremony"} up`} disabled={!index} onClick={() => move(index, index - 1)}>Up</button>
                  <button className={button} type="button" aria-label={`Move ${item.name || "ceremony"} down`} disabled={index === draft.schedule.length - 1} onClick={() => move(index, index + 1)}>Down</button>
                  <button className={button} type="button" onClick={() => setDraft((current) => ({
                    ...current, schedule: current.schedule.filter(({ key }) => key !== item.key),
                  }))}>Remove</button>
                </div>
              </fieldset>
            ))}
            <button type="button" className={`${button} mt-3`} disabled={draft.schedule.length >= 24} onClick={() => setDraft((current) => ({
              ...current, schedule: [...current.schedule, { key: crypto.randomUUID(), name: "", time: "", venue: "", details: "" }],
            }))}>Add ceremony</button>
          </details>
          <button className={button} type="button" onClick={() => { setArtwork(undefined); setArtworkError(""); setPhotos({}); setDraft(original); }}>Reset to published settings</button>
          <div className="grid gap-2 border-t border-stone-200 pt-4">
            <div className="flex flex-wrap gap-2">{saveButtons("bottom")}</div>
            <p className="text-sm text-stone-600">{saveHelp}</p>
            {saveMessages("bottom")}
          </div>
        </section>
        <section ref={previewPanel} data-tour-id="preview" className="min-w-0 lg:sticky lg:top-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-semibold">Invitation preview</h2>
            <button className={button} type="button" aria-pressed={!mobile} onClick={() => setMobile(false)}>Desktop</button>
            <button className={button} type="button" aria-pressed={mobile} onClick={() => setMobile(true)}>Mobile</button>
            {draft.fields.openingStyle !== "none" && (
              <button className={button} type="button" onClick={() => playOpening(draft)}>Replay opening</button>
            )}
            <a href={fullUrl} target="_blank" rel="noreferrer" className="text-sm underline">Open full preview</a>
            {!own && <button className={button} type="button" disabled={sharing || localPhotos} onClick={createShareLink}>
              {sharing ? "Creating link…" : "Create share link"}
            </button>}
          </div>
          {!localPhotos && share?.url && <div className="mb-3 grid gap-2 text-sm">
            <label className="grid gap-1">Read-only link · expires in 7 days
              <input className={control} value={share.url} readOnly onFocus={(event) => event.target.select()} />
            </label>
            <a href={`https://wa.me/?text=${encodeURIComponent(share.url)}`} target="_blank" rel="noreferrer"
              className="underline">Share on WhatsApp</a>
          </div>}
          {share?.error && <p role="alert" className="mb-3 text-sm text-red-800">{share.error}</p>}
          <iframe className={`mx-auto block h-[75vh] w-full rounded-lg border border-stone-300 ${mobile ? "max-w-[390px]" : ""}`}
            src={previewUrl} title="Wedding invitation preview" allow="autoplay" />
        </section>
      </div>
    </main>
  );
}
