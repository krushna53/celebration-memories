"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { afterOpeningOptions, appearanceFields, closingLayoutOptions, dateFormatOptions, eventPreviewFields, invitationPreviewFields, openingStartOptions, themes, weddingDesignHas, type PreviewDraft } from "./model";
import { sealMonogramLimit, weddingEnvelopeFilms, weddingCurtainFilms, weddingCaricatureOptions, weddingFileSlots, weddingMediaSlots, weddingPhotoSlots, weddingSectionText, type WeddingFileSlot, type WeddingMediaSlot } from "@/features/client-access/wedding-fields";
import { button, control, DraftField, DraftSelect, FileField, PhotoField, PictureField, WordField, type PickedPhoto } from "./draft-fields";
import { barSpots, isPictureSlot, labelOf, weddingSpot } from "./edit-spots";
import { readMessage, type FromFrame, type ToFrame } from "./preview-link";
import { ceremonyPhotoSlots, showsCeremonyPhotos, weddingPictures, weddingWords } from "@/lib/wedding-parts";

import { receptionIndex, scheduleFields, type PreviewCeremony } from "@/lib/wedding-content";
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

/** The editor's walkthrough: where each part of the invitation is filled in. Shown once per browser. */
function editorTour(own: OwnInvitation | undefined): TourStep[] {
  const checkout = needsPayment(own);
  return [
    { href: "hint", title: "Edit on the page itself", description: "Tap any text or photo in the preview and change it right there. The red pencil on a section opens everything in it." },
    { href: "bar-design", title: "Design", description: "Pick one of the wedding designs, its colours and its fonts. The preview updates as you change anything." },
    { href: "bar-opening", title: "Opening", description: "How guests first see your invitation: curtains, an envelope or a wax seal. Changing it replays it in the preview." },
    { href: "bar-music", title: "Music", description: "Keep the design's music, add your own song, or turn it off." },
    { href: "bar", title: "Everything else", description: "These buttons are for what you can't tap on the page yet, such as your story, a venue photo or a closing video." },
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

const tourSeenKey = "em-wedding-editor-tour-seen-2"; // 2: with the buttons over the preview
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
  /** After the invitation itself is saved: each new video, music file or picture of the design goes straight to Storage and onto the invitation. */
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
  function changePhoto(slot: WeddingMediaSlot, photo: PickedPhoto | null, schedule = draft.schedule) {
    const before = photos[slot];
    if (before) URL.revokeObjectURL(before.url);
    setPhotos((current) => ({ ...current, [slot]: photo ?? undefined }));
    const snapshot = { schedule, fields: { ...draft.fields, [slot]: photo ? "on" : "" } };
    setDraft(snapshot);
    // A new opening video plays in the preview straight away, like choosing another opening.
    if (photo && slot.startsWith("openingVideo")) playOpening(snapshot);
  }
  function changeCeremonyPhoto(item: PreviewCeremony, photo: PickedPhoto | null) {
    const slot = ceremonyPhotoSlots.find((name) => name === item.photo) ?? ceremonyPhotoSlots.find((name) => !draft.schedule.some((one) => one.photo === name))!;
    changePhoto(slot, photo, draft.schedule.map((one) => one.key === item.key ? { ...one, photo: photo ? slot : undefined } : one));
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
  useEffect(() => {
    // Their own invitation loads from the server, not this browser's demo draft.
    if (!own) {
      const stored = readStoredWeddingDraft();
      if (stored) {
        // Files picked before a reload are gone from this browser, so they have to be picked again.
        const files = Object.fromEntries(weddingMediaSlots.filter((slot) => slot in stored.draft.fields || slot in original.fields).map((slot) => [slot, original.fields[slot] ?? ""]));
        const first = { ...stored.draft, fields: { ...stored.draft.fields, ...files, ...requested } }, opens = first.fields.openingStyle !== "none";
        setDraft(first);
        setSettled(first);
        setRsvpQuestions(stored.rsvpQuestions);
        setOpeningPreview(opens ? { draft: first, run: 1 } : undefined);
        setFrameUrl(previewAddress(first, opens ? 1 : 0, opens));
      }
      setRestored(true);
    }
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
  // Each change draws the whole invitation again, so wait until typing pauses rather than on every keystroke.
  const [settled, setSettled] = useState(draft);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(draft), 400);
    return () => clearTimeout(timer);
  }, [draft]);
  const previewPanel = useRef<HTMLElement>(null);
  /** The opening is playing for `draft`; every new run starts the preview's page afresh. */
  const [openingPreview, setOpeningPreview] = useState<{ draft?: PreviewDraft; run: number } | undefined>(
    // Greet them with the invitation's opening, the way guests will first see it.
    () => initial.fields.openingStyle === "none" ? undefined : { draft, run: 1 });
  const activeOpening = openingPreview?.draft === draft;
  /** What a pencil or a button over the preview opened: a section, or one text or picture in it. */
  const [spotId, setSpotId] = useState("");
  /** So that the panel does not cover what is being changed. */
  const [panelAtTop, setPanelAtTop] = useState(false);
  const theme = draft.fields.weddingTheme, spot = spotId ? weddingSpot(theme, spotId) : undefined;
  /** What the page says where the design writes the words itself, as the preview last told. */
  const [pageWords, setPageWords] = useState<Record<string, string>>({});
  function draftChanges(snapshot: PreviewDraft) {
    const changes: Record<string, string> = {};
    for (const [key, value] of Object.entries(snapshot.fields)) {
      if (value !== (original.fields[key] ?? "")) changes[key] = value;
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
  function previewAddress(snapshot: PreviewDraft, run: number, opening: boolean, wait = false) {
    return `${path}?${new URLSearchParams({ ...draftChanges(snapshot), ...localArtwork, view: opening ? "inline-opening" : "inline", ...(wait ? { wait: "1" } : {}), run: String(run) })}`;
  }
  // While its words are edited the opening waits for a tap
  const previewUrl = previewAddress(activeOpening ? draft : settled, openingPreview?.run ?? 0, Boolean(activeOpening || spot?.opening), spot?.opening);
  // The frame loads once; after that it gets each change as a message and shows it on the page as it stands.
  const frame = useRef<HTMLIFrameElement>(null);
  const [frameUrl, setFrameUrl] = useState(previewUrl);
  const tellFrame = () => frame.current?.contentWindow?.postMessage({ source: "wedding-editor", url: previewUrl, editing: spotId } satisfies ToFrame, window.location.origin);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { tellFrame(); }, [previewUrl, spotId]);
  const onFrameMessage = useRef<(message: FromFrame) => void>(undefined);
  onFrameMessage.current = ({ edit, low, words }) => {
    if (words) setPageWords((before) => ({ ...before, ...words }));
    if (edit) openSpot(edit, low);
    else tellFrame(); // it has just loaded
  };
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      const message = readMessage<FromFrame>(event, frame.current?.contentWindow, "wedding-preview");
      if (message) onFrameMessage.current?.(message);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);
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

  function openSpot(id: string, atTop = false) {
    setSpotId(id);
    setPanelAtTop(atTop);
    // The opening may have played already: show it once more, waiting this time
    if (weddingSpot(theme, id)?.opening && !spot?.opening) setOpeningPreview((previous) => ({ run: (previous?.run ?? 0) + 1 }));
    // The fields open over the lower half of the preview, so bring it up
    if ((previewPanel.current?.getBoundingClientRect().top ?? 0) > window.innerHeight * 0.12) previewPanel.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function closeSpot() {
    setSpotId("");
    if (spot?.opening) setOpeningPreview((previous) => previous && { run: previous.run });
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

  // Fields that the form and the pencils' panel share
  const openingField = () => (
    <label className="grid gap-1 text-sm font-medium">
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
  );
  const text = (key: string, label: string, more?: { limit?: number; multiline?: boolean; rows?: number; type?: string }) => (
    <DraftField key={key} label={label} value={draft.fields[key] ?? ""} change={(value) => update(key, value)} {...more} />
  );
  const choice = (key: string, label: string, options: Parameters<typeof DraftSelect>[0]["options"]) => (
    <DraftSelect key={key} label={label} value={draft.fields[key] ?? ""} options={options} change={(value) => update(key, value)} />
  );
  const media = <T extends WeddingMediaSlot>(slot: T) => ({ on: draft.fields[slot] === "on", picked: photos[slot], change: (file: PickedPhoto | null) => changePhoto(slot, file) });
  /** One field of the form, or nothing where it would do nothing. */
  function formField(key: string) {
    const opens = draft.fields.openingStyle !== "none";
    switch (key) {
      case "sealMonogram": return draft.fields.openingStyle === "envelope" ? text(key, "Wax seal initials", { limit: sealMonogramLimit }) : null;
      case "openingVideo": return has.openingControls && opens ? <FileField key={key} slot={key} label="Your own opening video, upright for phones (optional, plays instead of the opening above)" {...media(key)} /> : null;
      case "openingVideoWide": return has.openingControls && opens ? <FileField key={key} slot={key} label="Wide opening video for computers (optional)" {...media(key)} /> : null;
      case "openingStart": return has.openingControls && opens ? choice(key, "How it opens", openingStartOptions) : null;
      case "afterOpening": return has.openingControls && opens ? choice(key, "After it opens", afterOpeningOptions) : null;
      case "invitationAudio": return has.music && (opens || !has.openingControls)
        ? choice(key, "Background music", [["", "The design’s music"], ["off", "No music"], ...(original.fields.invitationAudio && original.fields.invitationAudio !== "off" ? [[original.fields.invitationAudio, "Your music"] as const] : [])]) : null;
      case "ownMusic": return has.openingControls && opens && draft.fields.invitationAudio !== "off" ? <FileField key={key} slot={key} label="Your own music (optional)" {...media(key)} /> : null;
      case "@questions": return <DraftField key={key} label="Custom RSVP questions, one per line" value={rsvpQuestions} limit={800} multiline change={setRsvpQuestions} />;
      case "@place": return <div key={key} className="grid gap-1">
        <p className="text-sm font-medium">Find the wedding venue</p>
        <VenueAutocomplete inputClassName={control} onSelect={(place) => setDraft((current) => ({
          ...current, fields: { ...current.fields, venueName: place.name, venueAddress: placeFullAddress(place) },
        }))} />
      </div>;
      case "venueMap": return text(key, "Map search or Google Maps link (optional, if the address opens the wrong place)", { limit: 500 });
      case "venuePhoto": return <PhotoField key={key} label="Venue photo (optional)" {...media(key)} />;
      case "closingPhoto": return has.closingPhoto ? <PhotoField key={key} label="Closing photo at the end of the page (optional)" {...media(key)} /> : null;
      case "closingVideo": return has.closingPhoto ? <FileField key={key} slot={key} label="Closing video at the end of the page (optional)" {...media(key)} /> : null;
      case "closingLayout": return has.closingPhoto && (draft.fields.closingPhoto === "on" || draft.fields.closingVideo === "on") ? choice(key, "Closing photo and video style", closingLayoutOptions) : null;
      case "startAt": return text(key, "Wedding date and time", { type: "datetime-local" });
      case "dateFormat": return has.coverDate ? choice(key, "Date format", dateFormatOptions) : null;
      case "coverDate": return has.coverDate ? text(key, "Date on the cover in your own words (optional, e.g. 23rd–24th Nov 2026)", { limit: 120 }) : null;
    }
    const about = invitationPreviewFields.find(([name]) => name === key);
    if (about) {
      const long = ["gift", "closing", "accommodation", "travel", "coupleStory"].includes(key);
      return text(key, about[1], { limit: long || key === "heroImage" ? 2000 : 240, multiline: long });
    }
    const event = eventPreviewFields.find(([name]) => name === key);
    if (event) return text(key, event[1], { limit: 2000, multiline: key === "wishMessage" || key === "dressCode", rows: key === "wishMessage" ? 7 : 3 });
    const heading = weddingSectionText.find((entry) => entry.key === key);
    return heading ? text(key, heading.label) : null;
  }
  const artworkFields = (tour?: string) => <>
    <label data-tour-id={tour} className="grid gap-1 text-sm font-medium">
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
  </>;
  const designField = () => (
    <label className="grid gap-1 text-sm font-medium">
      Wedding design
      <select value={draft.fields.weddingTheme} className={control} onChange={(event) => update("weddingTheme", event.target.value)}>
        {themes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  );
  const appearanceField = ([key, label, options]: (typeof appearanceFields)[number]) => (
    <label key={key} className="grid gap-1 text-sm font-medium">
      {label}
      <select className={control} value={draft.fields[key]} onChange={(event) => update(key, event.target.value)}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
  const ceremonyFields = (item: PreviewCeremony, index: number) => <>
    {scheduleFields.map(([key, label]) => <DraftField key={key} label={label} value={item[key] ?? ""} limit={2000}
      change={(value) => changeCeremony(item.key, key, value)} multiline={key === "details"} />)}
    <div className="flex flex-wrap gap-1">
      <button className={button} type="button" aria-label={`Move ${item.name || "ceremony"} up`} disabled={!index} onClick={() => move(index, index - 1)}>Up</button>
      <button className={button} type="button" aria-label={`Move ${item.name || "ceremony"} down`} disabled={index === draft.schedule.length - 1} onClick={() => move(index, index + 1)}>Down</button>
      <button className={button} type="button" onClick={() => setDraft((current) => ({
        ...current, schedule: current.schedule.filter(({ key }) => key !== item.key),
      }))}>Remove</button>
    </div>
  </>;
  const addCeremony = (
    <button type="button" className={`${button} mt-3`} disabled={draft.schedule.length >= 24} onClick={() => setDraft((current) => ({
      ...current, schedule: [...current.schedule, { key: crypto.randomUUID(), name: "", time: "", venue: "", details: "" }],
    }))}>Add ceremony</button>
  );

  // The pencils over the preview open the same fields here, with what only the page has: the design's own words and pictures
  const ceremonyPanel = (item: PreviewCeremony | undefined) => item && <div data-lines className="col-span-full grid gap-2 sm:grid-cols-2">
    {ceremonyFields(item, draft.schedule.indexOf(item))}
    {showsCeremonyPhotos(theme) && <PictureField label="Picture" remove="Remove picture" on={Boolean(item.photo) && draft.fields[item.photo!] === "on"} picked={photos[item.photo as WeddingMediaSlot]} change={(photo) => changeCeremonyPhoto(item, photo)} />}
  </div>;
  function panelField(key: string): React.ReactNode {
    switch (key) {
      case "@names": return <>{formField("bride")}{formField("groom")}</>;
      case "@artwork": return artworkFields();
      case "@schedule": return <div className="col-span-full grid gap-2">
        {draft.schedule.map((item) => <details key={item.key} className="rounded-lg border border-stone-200 p-3">
          <summary className="cursor-pointer text-sm font-medium">{item.name || "New ceremony"}</summary>
          <div className="mt-3">{ceremonyPanel(item)}</div>
        </details>)}
        <div>{addCeremony}</div>
      </div>;
      case "@reception": return ceremonyPanel(draft.schedule[receptionIndex(draft.schedule)]) ?? <p className="text-sm text-stone-600">Add a ceremony named “Reception” and it shows here on its own stage.</p>;
      case "weddingTheme": return designField();
      case "openingStyle": return openingField();
    }
    const look = appearanceFields.find(([name]) => name === key);
    if (look) return appearanceField(look);
    const word = weddingWords(theme).find((entry) => entry.key === key);
    if (word) return <WordField word={word} saved={draft.fields[key] ?? ""} shown={pageWords[key]} change={(value) => update(key, value)} />;
    if (isPictureSlot(key)) return <PictureField label={labelOf(theme, key)} art={weddingPictures(theme).find(({ slot }) => slot === key)?.art} {...media(key as WeddingMediaSlot)} />;
    return formField(key);
  }
  /** The buttons over the preview: what has no place on the page, or nothing on it yet. */
  const barButtons = barSpots(theme, draft.fields).filter(({ keys }) => keys.some((key) => panelField(key)));
  const hasMusicButton = barButtons.some(({ id }) => id === "music");
  const tourSteps = useMemo(() => editorTour(own).filter(({ href }) => href !== "bar-music" || hasMusicButton), [own, hasMusicButton]);
  const lines = spot?.keys.filter((key) => scheduleFields.some(([name]) => key === `@${name}`) || key === "@photo") ?? [];
  const ceremony = spot && lines.length ? draft.schedule[spot.ceremony ?? 0] : undefined;
  const panelFields = spot?.keys.filter((key) => !lines.includes(key)).map((key) => ({ key, field: panelField(key) })).filter(({ field }) => field) ?? [];
  /** Puts the cursor in the clicked text's field (on a computer: a phone's keyboard would hide the page). */
  const panelBox = useRef<HTMLElement>(null);
  useEffect(() => {
    const panel = panelBox.current;
    if (!panel) return;
    const at = lines[0] ? scheduleFields.findIndex(([name]) => lines[0] === `@${name}`) : -1;
    const fields = [...panel.querySelectorAll<HTMLElement>(lines[0] ? "[data-lines] input, [data-lines] textarea" : "[data-key] input, [data-key] textarea, [data-key] select")];
    const first = lines[0] === "@photo" ? fields.find((one) => one.matches("[type=file]")) : fields[Math.max(at, 0)];
    if (window.matchMedia("(pointer: fine)").matches) first?.focus({ preventScroll: true });
    if (at > 0 || lines[0] === "@photo") first?.scrollIntoView({ block: "nearest" });
    // Only when another pencil is clicked: typing in the form must not lose the cursor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotId]);
  const panel = spot && <section key={spot.id} ref={panelBox} role="dialog" aria-label={`Edit ${spot.label}`} onKeyDown={(event) => { if (event.key === "Escape") closeSpot(); }}
    className={`fixed inset-x-0 z-50 flex max-h-[52vh] flex-col border border-stone-300 bg-stone-50 pb-[env(safe-area-inset-bottom)] shadow-2xl lg:absolute lg:inset-x-4 lg:mx-auto lg:max-h-[min(44vh,25rem)] lg:max-w-3xl lg:rounded-2xl lg:pb-0 ${panelAtTop ? "top-0 rounded-b-2xl lg:top-3" : "bottom-0 rounded-t-2xl lg:bottom-3"}`}>
    <header className="flex items-center gap-3 border-b border-stone-200 px-4 py-2.5">
      <h3 className="min-w-0 flex-1 font-semibold">{ceremony?.name || spot.label}</h3>
      {!spot.whole && <button type="button" className="text-sm underline" onClick={() => openSpot(spot.section, panelAtTop)}>All of this section</button>}
      <button type="button" className="rounded-lg bg-[#70252b] px-5 py-2 text-sm font-semibold text-white" onClick={closeSpot}>Done</button>
    </header>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] items-start gap-4 overflow-y-auto overscroll-contain p-4 [&>:has(>label>textarea)]:col-span-full max-lg:[&_:is(input,select,textarea)]:text-base">
      {ceremonyPanel(ceremony)}
      {panelFields.map(({ key, field }) => <div key={key} data-key={key} className="contents">{field}</div>)}
      {!ceremony && !panelFields.length && <p className="text-sm text-stone-600">Nothing to change here with the opening and design you chose.</p>}
    </div>
  </section>;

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
          {openingField()}
          {["sealMonogram", "openingVideo", "openingVideoWide", "openingStart", "afterOpening", "invitationAudio", "ownMusic"].map(formField)}
          {artworkFields("artwork")}
          <a href={fullUrl} target="_blank" rel="noreferrer" className="text-sm underline">Preview the opening</a>
          {formField("@questions")}
          <h2 className="text-lg font-semibold">Design</h2>
          {designField()}
          {appearanceFields.map(appearanceField)}
          <details open className="rounded-lg border border-stone-200 p-3">
            <summary data-tour-id="details" className="cursor-pointer font-medium">Wedding information</summary>
            <div className="mt-4 grid gap-3">
              {invitationPreviewFields.map(([key]) => formField(key))}
              {formField("@place")}
              {eventPreviewFields.map(([key]) => formField(key))}
              {["venueMap", "venuePhoto", "closingPhoto", "closingVideo", "closingLayout", "startAt", "dateFormat", "coverDate"].map(formField)}
            </div>
          </details>
          <details className="rounded-lg border border-stone-200 p-3">
            <summary className="cursor-pointer font-medium">Headings and button labels</summary>
            <div className="mt-4 grid gap-3">
              {weddingSectionText.map(({ key }) => formField(key))}
            </div>
          </details>
          <details className="rounded-lg border border-stone-200 p-3">
            <summary data-tour-id="schedule" className="cursor-pointer font-medium">Ceremony schedule</summary>
            {draft.schedule.map((item, index) => (
              <fieldset key={item.key} className="mt-4 grid gap-2 rounded border border-stone-200 p-2">
                <legend className="font-medium">{item.name || "New ceremony"}</legend>
                {ceremonyFields(item, index)}
              </fieldset>
            ))}
            {addCeremony}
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
          {/* What has no place on the page, or nothing on it yet; the rest has its pencil there */}
          <p data-tour-id="hint" className="mb-2 w-fit text-sm font-semibold text-stone-800">Tap any text or photo to edit</p>
          <div role="toolbar" aria-label="Also edit" data-tour-id="bar" className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-wrap">
            {barButtons.map(({ id, label, barLabel }) => (
              <button key={id} type="button" data-tour-id={`bar-${id}`} aria-pressed={spot?.section === id} onClick={() => openSpot(id)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#e5503c] bg-white px-3 py-1.5 text-sm font-semibold text-[#c23b28] hover:bg-stone-100 aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-white">
                <Pencil size={13} aria-hidden /> {barLabel ?? label}
              </button>
            ))}
          </div>
          <div className="relative">
            <iframe ref={frame} className={`mx-auto block h-[75vh] w-full rounded-lg border border-stone-300 ${mobile ? "max-w-[390px]" : ""}`}
              src={frameUrl} title="Wedding invitation preview" allow="autoplay" />
            {panel}
          </div>
        </section>
      </div>
    </main>
  );
}
