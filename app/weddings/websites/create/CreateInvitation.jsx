"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { InviteShell } from "@/features/sacred-garden/components";
import { SacredGardenInvitation, SgEnvelope } from "@/features/sacred-garden/components/garden";
import { formGroupsFor, sampleDefaults, sampleFor, buildInvitation, DESIGN_MUSIC, SAMPLE_CLOSING_VIDEO, colorFields, slugOptions, slugFor, withField, programRows, programText } from "@/features/sacred-garden/lib/invitation-form";
import DesignFrame from "@/features/sacred-garden/DesignFrame";
import { AdminTourController } from "@/features/admin/tour/admin-tour-controller";
import ChosenOpening from "@/features/sacred-garden/ChosenOpening";
import EditPencils from "@/features/sacred-garden/EditPencils";
import { makerTour, markTourSeen, tourSeen } from "./maker-tour";
import { barSpots, editSpots, spotById } from "@/features/sacred-garden/lib/edit-spots";
import { isChanged, isShown, partsFor } from "@/features/sacred-garden/lib/page-parts";
import { readImage } from "@/features/sacred-garden/lib/image-upload";
import useGrokFilm from "./useGrokFilm";
import { dmSans } from "@/lib/fonts";
import { supabaseBrowser } from "@/lib/supabase/client";
import { requestEventDesignUploadAction, requestWeddingMediaUploadAction, saveEventDesignAction, saveWeddingDesignAction } from "@/features/sacred-garden/actions";
import { requestGardenUploadAction, saveGardenAction, startGardenDraftAction } from "@/features/sacred-garden/guided-actions";
import { weddingPublicationPriceLabelFor } from "@/lib/wedding-publication";
import s from "./create.module.css";

const PRICE = weddingPublicationPriceLabelFor("sacred-garden");

// the form's own clean text font (the invitation on the right keeps its design fonts)
const formFont = dmSans;

const CLOSING = ["couplePhoto", "closingVideo", "closingLayout"]; // one of them shows at a time

const MAX_AUDIO_MB = 15;
const MAX_VIDEO_MB = 50; // kept in the browser until Publish uploads it to storage

/** One picture: upload from the device, or paste a URL. Empty = the design's own picture. art: a decoration, which keeps its see-through background. */
function ImageField({ value, onChange, art = false }) {
  const [error, setError] = useState("");
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try { onChange(await readImage(file, 1600, art)); setError(""); } catch (err) { setError(err.message); }
  };
  const uploaded = value.startsWith("data:");
  return <div className={s.imageField}>
    {value ? <img className={s.thumb} src={value} alt="" /> : <p className={s.hint}>Showing the design&apos;s picture.</p>}
    <div className={s.row}>
      <label className={s.fileBtn}>{value ? "Change photo" : "Upload photo"}<input type="file" accept="image/*" hidden onChange={pick} /></label>
      {value && <button type="button" className={s.linkBtn} onClick={() => onChange("")}>Remove</button>}
    </div>
    {!uploaded && <input className={s.input} placeholder="…or paste an image link" value={value} onChange={(e) => onChange(e.target.value)} />}
    {error && <p className={s.error}>{error}</p>}
  </div>;
}

/** Background music: the design's track, an uploaded file, a link, or none (empty). */
function AudioField({ value, onChange }) {
  const [error, setError] = useState("");
  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_AUDIO_MB * 1024 * 1024) { setError(`Please pick a file under ${MAX_AUDIO_MB} MB.`); return; }
    const reader = new FileReader();
    reader.onload = () => { onChange(reader.result); setError(""); };
    reader.onerror = () => setError("This file could not be read. Try an MP3.");
    reader.readAsDataURL(file);
  };
  const uploaded = value.startsWith("data:");
  const design = value === DESIGN_MUSIC;
  return <div className={s.imageField}>
    <p className={s.hint}>{design ? "Playing the design's music." : uploaded ? "Your uploaded music." : value ? "Music from your link." : "No music."}</p>
    {value && <audio className={s.audio} controls preload="none" src={value} />}
    <div className={s.row}>
      <label className={s.fileBtn}>{uploaded ? "Change music" : "Upload music"}<input type="file" accept="audio/*" hidden onChange={pick} /></label>
      {!design && <button type="button" className={s.linkBtn} onClick={() => { onChange(DESIGN_MUSIC); setError(""); }}>Use the design&apos;s music</button>}
      {value && <button type="button" className={s.linkBtn} onClick={() => onChange("")}>No music</button>}
    </div>
    {!uploaded && <input className={s.input} placeholder="…or paste a music link (MP3)" value={design ? "" : value} onChange={(e) => onChange(e.target.value)} />}
    {error && <p className={s.error}>{error}</p>}
  </div>;
}

/**
 * A video: an uploaded file, a link, the sample (when there is one), or none.
 * sample: the sample video's path, or null for none. empty: the hint while no video is set; reset: the button that clears it.
 */
function VideoField({ value, onChange, sample = SAMPLE_CLOSING_VIDEO, empty = "No video: the couple photo is shown.", reset = "Remove" }) {
  const [error, setError] = useState("");
  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) { setError(`Please pick a video under ${MAX_VIDEO_MB} MB, or paste a link to a bigger one.`); return; }
    const reader = new FileReader();
    reader.onload = () => { onChange(reader.result); setError(""); };
    reader.onerror = () => setError("This file could not be read. Try an MP4.");
    reader.readAsDataURL(file);
  };
  const uploaded = value.startsWith("data:");
  const isSample = Boolean(sample) && value === sample;
  return <div className={s.imageField}>
    <p className={s.hint}>{isSample ? "Showing the sample video." : uploaded ? "Your uploaded video." : value ? "Video from your link." : empty}</p>
    {value && <video className={s.thumb} src={value} muted playsInline controls preload="metadata" />}
    <div className={s.row}>
      <label className={s.fileBtn}>{uploaded ? "Change video" : "Upload video"}<input type="file" accept="video/mp4" hidden onChange={pick} /></label>
      {sample && !isSample && <button type="button" className={s.linkBtn} onClick={() => { onChange(sample); setError(""); }}>Use the sample video</button>}
      {value && <button type="button" className={s.linkBtn} onClick={() => { onChange(""); setError(""); }}>{reset}</button>}
    </div>
    {!uploaded && <input className={s.input} placeholder="…or paste a video link (MP4)" value={isSample ? "" : value} onChange={(e) => onChange(e.target.value)} />}
    {error && <p className={s.error}>{error}</p>}
  </div>;
}

/** A dropdown; for fonts each choice is also shown in its own lettering. */
function SelectField({ value, onChange, choices, sample }) {
  // a choice can name the group it stands in
  const groups = [...new Set(choices.map(([, , group]) => group))];
  const options = (of) => choices.filter(([, , group]) => group === of).map(([v, label]) => <option key={v} value={v}>{label}</option>);
  return <>
    <select className={s.input} value={value} onChange={(e) => onChange(e.target.value)}>
      {groups.length > 1 ? choices.map(([v, label, group], i) => (!group ? <option key={v} value={v}>{label}</option>
        : group !== choices[i - 1]?.[2] && <optgroup key={group} label={group}>{options(group)}</optgroup>)) : options(groups[0])}
    </select>
    {sample && <span className={s.fontSample} style={sample}>Kabir &amp; Aditi — Wedding Day</span>}
  </>;
}

/** One event of the schedule, from its pencil on the page: `n` is its place in the form's Schedule box, where it is kept as text; first: the line whose pencil was pressed. */
function EventFields({ value, n, first, onChange }) {
  const [row, setRow] = useState(() => programRows(value)[n]);
  if (!row) return <p className={s.hint}>This event is not in the schedule any more.</p>;
  const put = (key) => (e) => {
    const next = { ...row, [key]: e.target.value };
    setRow(next);
    // a line with only a time would read as a day, so an event waits for its name
    if (next.title.trim()) onChange(programText(programRows(value).map((old, i) => (i === n ? next : old))));
  };
  return [["title", "Event"], ["day", "Day (e.g. Tuesday, 24th Nov)"], ["time", "Time (e.g. 7pm)"], ["location", "Location (optional)"], ["note", "Note (optional)"]]
    .map(([key, label]) => <label key={key} className={s.label}><span>{label}</span><input className={s.input} data-first={key === first ? "" : undefined} value={row[key]} onChange={put(key)} /></label>);
}

/** The website link: one-click choices made from the names, or the couple's own. Empty = the first choice. */
function SlugField({ value, onChange, options, current }) {
  return <>
    <div className={s.presets}>
      {options.map((o) => <button key={o} type="button" className={`${s.preset} ${o === current ? s.presetOn : ""}`} aria-pressed={o === current} onClick={() => onChange(o)}>{o}</button>)}
    </div>
    <input className={s.input} value={value} maxLength={60} placeholder={current} onChange={(e) => onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} />
    <p className={s.hint}>Your website will be at /events/{current}</p>
  </>;
}

/**
 * An uploaded file still held in the form as a data: URL → stored in Supabase Storage; returns its "media:" ref.
 * requestUpload(kind, contentType, size): the signed upload from the wizard (draft token) or the dashboard (event id).
 */
async function uploadDataUrl(requestUpload, dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  const kind = blob.type.startsWith("image/") ? "image" : blob.type.startsWith("video/") ? "video" : "audio";
  const signed = await requestUpload(kind, blob.type, blob.size);
  if (!signed.success) throw new Error(signed.error);
  const { bucket, path, uploadToken, contentType, ref } = signed.data;
  const { error } = await supabaseBrowser().storage.from(bucket).uploadToSignedUrl(path, uploadToken, new Blob([blob], { type: contentType }));
  if (error) throw new Error(error.message);
  return ref;
}

/**
 * Left: the form. Right: the invitation in the chosen design, updated as you type or upload.
 * On its own page: Pay and Save draft keep it as the visitor's own draft (features/sacred-garden/guided-actions.ts), then
 * /account/weddings takes sign-in, payment and publishing. `own`: that saved website, opened from the account page.
 * `inWizard`: shown as the wizard's Design step (app/start/[token]/design), so the button reads Save & Continue.
 * `rsvp`: the site's live RSVP section, shown in the preview where the design's own RSVP was (as on the published event).
 * `eventId`: the dashboard's Wedding Design page (app/admin/(dashboard)/wedding-design) — Save keeps the design on that
 * event and stays here.
 * @param {{ draftToken?: string | null, initialForm?: Record<string, string>, inWizard?: boolean, rsvp?: import("react").ReactNode, eventId?: string | null, own?: { weddingId: string, live: boolean, paid: boolean, accountHref: string } | null }} props
 */
export default function CreateInvitation({ draftToken = null, initialForm = sampleDefaults, inWizard = false, rsvp = null, eventId = null, own = null }) {
  const router = useRouter();
  const [form, setForm] = useState(initialForm);
  const [envelope, setEnvelope] = useState(false); // the opening over the page: true = as a guest gets it, "play" = by itself, once
  const [spotId, setSpotId] = useState(""); // the section being edited on the page itself, with its pencil
  const pane = useRef(null);
  const [pencils, setPencils] = useState(false); // pencils in the full-screen preview
  const [publish, setPublish] = useState({ busy: false, error: "", saved: false });
  // files already uploaded (data: URL → "media:" ref), so saving again doesn't upload them twice
  const uploads = useRef(new Map());
  const guided = !eventId && !inWizard; // paid for on its own
  const unpaid = guided && !own?.live && !own?.paid;
  const paidWebsite = own?.paid ? own.weddingId : null; // its price includes the seal
  const c = useMemo(() => buildInvitation(form), [form]);
  const garden = !form.showcase; // Sacred Garden: the only design with the wax-seal envelope film
  const noFilmYet = garden && !c.envelope.ready && !c.opening;
  const readyOpening = Boolean(c.opening) && c.opening !== "none"; // chosen in place of the design's own
  // another design keeps the couple's details; untouched sample details become that design's own sample
  const chooseDesign = (showcase) => setForm((f) => {
    const sample = sampleFor(f.showcase);
    return Object.keys(sample).every((key) => f[key] === sample[key]) ? sampleFor(showcase) : { ...f, showcase };
  });
  const set = (key) => (value) => setForm((f) => withField(f, key, value));
  // like the wedding editor: another opening plays straight away
  const chooseOpening = (value) => {
    set("openingFilm")(value);
    if (value ? value !== "none" : garden) setEnvelope("play");
  };
  const fontSample = (key) => (key === "fontBodyStyle"
    ? { fontFamily: `"${form.fontBody}", serif`, fontStyle: form.fontBodyStyle }
    : key.startsWith("font") ? { fontFamily: `"${form[key]}", serif` } : null);

  const slug = slugFor(form);
  // Grok re-letters our envelope film whenever the couple's initials change (not needed while their own opening video is used)
  const grok = useGrokFilm(c.monogram, form.introVideo || !garden || c.opening ? c.monogram : form.envelopeLetters, (film, letters) => {
    setForm((f) => ({ ...f, envelopeFilm: film, envelopeLetters: letters }));
    if (paidWebsite) setPublish({ busy: false, error: "", saved: `Your ${letters} seal is ready. Press ${own.live ? "Publish changes" : "Save changes"} to keep it.` });
  }, paidWebsite);

  // On its own page: save the website (a draft until it is paid for), then sign-in and payment, or keep editing
  const saveGuided = async (mode) => {
    if (publish.busy) return;
    if (!form.groom.trim() || !form.bride.trim()) { setPublish({ busy: false, error: "Add both names first.", saved: "" }); return; }
    if (!form.date) { setPublish({ busy: false, error: "Pick the wedding date and time.", saved: "" }); return; }
    setPublish({ busy: mode, error: "", saved: "" });
    const id = own?.weddingId ?? null;
    try {
      if (!id) {
        const started = await startGardenDraftAction();
        if (!started.success) throw new Error(started.error);
      }
      const saved = { ...form }; // a link they didn't type stays empty, so it keeps following the names
      for (const [key, value] of Object.entries(saved)) {
        if (typeof value !== "string" || !value.startsWith("data:")) continue;
        if (!uploads.current.has(value)) uploads.current.set(value, await uploadDataUrl((...a) => requestGardenUploadAction(id, ...a), value));
        saved[key] = uploads.current.get(value);
      }
      const result = await saveGardenAction(id, saved);
      if (!result.success) throw new Error(result.error);
      // the server deletes files this save no longer uses, so picking one of them again must upload it again
      const kept = new Set(Object.values(saved));
      for (const [value, ref] of uploads.current) if (!kept.has(ref)) uploads.current.delete(value);
      if (unpaid && mode === "pay") { window.location.assign(own?.accountHref ?? "/account/weddings/resume?for=website"); return; }
      if (!result.data.signedIn) { window.location.assign("/account/weddings/resume?for=website&then=edit"); return; }
      setPublish({ busy: false, error: "", saved: unpaid ? "Draft saved to your account." : own.live ? "Saved. Your changes are live." : "Saved." });
    } catch (e) { setPublish({ busy: false, error: e.message || "Your website could not be saved.", saved: "" }); }
  };

  // Wizard and dashboard: upload the couple's files, save the design on the event, then on to the next wizard step
  const publishSite = async () => {
    if (publish.busy) return;
    if (noFilmYet) { setPublish({ busy: false, error: `Wait until Grok has put ${c.monogram} on the envelope film, then save.`, saved: false }); return; }
    setPublish({ busy: true, error: "", saved: false });
    const upload = async (requestUpload, value) => {
      if (!uploads.current.has(value)) uploads.current.set(value, await uploadDataUrl(requestUpload, value));
      return uploads.current.get(value);
    };
    try {
      if (eventId) {
        const saved = { ...form, slug };
        for (const [key, value] of Object.entries(saved)) {
          if (typeof value === "string" && value.startsWith("data:")) saved[key] = await upload((...a) => requestEventDesignUploadAction(eventId, ...a), value);
        }
        const result = await saveEventDesignAction(eventId, saved);
        if (!result.success) throw new Error(result.error);
        setPublish({ busy: false, error: "", saved: true });
        router.refresh();
        return;
      }
      const saved = { ...form, slug };
      for (const [key, value] of Object.entries(saved)) {
        if (typeof value === "string" && value.startsWith("data:")) saved[key] = await upload((...a) => requestWeddingMediaUploadAction(draftToken, ...a), value);
      }
      const result = await saveWeddingDesignAction(draftToken, saved);
      if (!result.success) throw new Error(result.error);
      router.push(result.data.href);
    } catch (e) { setPublish({ busy: false, error: e.message || "Your website could not be saved.", saved: false }); }
  };

  const field = ([key, label, type = "text", choices]) => {
    if (key === "showcase") return <div key={key} className={s.presets} role="radiogroup" aria-label={label}>
      {choices.map(([value, name]) => <button key={name} type="button" role="radio" aria-checked={form.showcase === value}
        className={`${s.preset} ${form.showcase === value ? s.presetOn : ""}`} onClick={() => chooseDesign(value)}>{name}</button>)}
    </div>;
    if (type === "slug") return <div key={key} className={s.label}><span>{label}</span><SlugField value={form.slug} onChange={set("slug")} options={slugOptions(form)} current={slug} /></div>;
    if (type === "image") return <div key={key} className={s.label}><span>{label}</span><ImageField value={form[key]} onChange={set(key)} /></div>;
    if (key === "introVideoDesktop") return <div key={key} className={s.label}><span>{label}</span>
      <VideoField value={form[key] ?? ""} onChange={set(key)} sample={null} empty="None: computers show the phone video." /></div>;
    if (key === "introVideo") return <div key={key} className={s.label}><span>{label}</span>
      <VideoField value={form[key] ?? ""} onChange={set(key)} sample={null} empty={`The design's wax-seal envelope (${c.monogram}).`} reset="Use the design's envelope" /></div>;
    if (type === "video") return <div key={key} className={s.label}><span>{label}</span><VideoField value={form[key]} onChange={set(key)} /></div>;
    if (type === "audio") return <div key={key} className={s.label}><span>{label}</span><AudioField value={form[key]} onChange={set(key)} /></div>;
    if (type === "color") return <label key={key} className={s.colorRow}>
      <input type="color" className={s.swatchInput} value={form[key]} onChange={(e) => set(key)(e.target.value)} />
      <span>{label}</span>
      <input className={`${s.input} ${s.hex}`} value={form[key]} maxLength={7} aria-label={`${label} (hex)`}
        onChange={(e) => { const v = e.target.value.trim(); if (/^#[0-9a-f]{0,6}$/i.test(v)) set(key)(v); }} />
    </label>;
    return <label key={key} className={s.label} data-tour-id={key === "groom" ? "form" : undefined}>
      <span>{label}</span>
      {type === "select" ? <SelectField value={form[key] ?? ""} onChange={key === "openingFilm" ? chooseOpening : set(key)} choices={choices} sample={fontSample(key)} />
        : type === "textarea" ? <textarea className={s.input} rows={4} value={form[key]} onChange={(e) => set(key)(e.target.value)} />
          : <input className={s.input} type={type} value={form[key]} onChange={(e) => set(key)(e.target.value)} />}
    </label>;
  };

  const presetRow = (group) => <div className={s.presets}>
    {group.presets.map(([name, k]) => {
      const on = form.colorAccent === k.accent && form.colorBackground === k.background && form.colorText === k.text;
      return <button key={name} type="button" className={`${s.preset} ${on ? s.presetOn : ""}`} aria-pressed={on}
        onClick={() => setForm((f) => ({ ...f, ...colorFields(k) }))}>
        <span className={s.dots} aria-hidden="true">{[k.background, k.accent, k.text, k.button].map((c) => <i key={c} style={{ background: c }} />)}</span>
        {name}
      </button>;
    })}
  </div>;

  // one at a time: picking video starts from the sample reel, picking photo drops the video
  const closingChoice = () => <div className={s.presets} role="radiogroup" aria-label="Photo or video">
    {[["photo", "Photo"], ["video", "Video"]].map(([kind, name]) => {
      const on = (form.closingVideo ? "video" : "photo") === kind;
      return <button key={kind} type="button" role="radio" aria-checked={on} className={`${s.preset} ${on ? s.presetOn : ""}`}
        onClick={() => setForm((f) => (kind === "video" ? { ...f, closingVideo: f.closingVideo || SAMPLE_CLOSING_VIDEO, couplePhoto: "" } : { ...f, closingVideo: "" }))}>{name}</button>;
    })}
  </div>;
  const closingFields = (fields) => fields.filter(([key]) => key === (form.closingVideo ? "closingVideo" : "couplePhoto"));

  // the fields of the section whose pencil was pressed, over the preview; they are the form's own, so both stay the same
  const spot = spotById(form.showcase, spotId);
  const spotGroups = spot ? formGroupsFor(form.showcase).filter((group) => group.fields.some(([key]) => spot.keys.includes(key))) : [];
  const spotFields = spot ? spot.keys.flatMap((key) => spotGroups.flatMap((group) => group.fields.filter(([name]) => name === key))) : [];
  // …then what only the page has: its other words and pictures (lib/page-parts.js), and whether they are still the design's
  const spotParts = spot ? spot.keys.flatMap((key) => partsFor(form.showcase).filter((part) => part.key === key && isShown(part, form))) : [];
  const choosing = spotGroups.some((group) => group.closingChoice);
  const partField = (part) => {
    const { key, label, type, value, art } = part, saved = form[key], put = (next) => setForm((f) => ({ ...f, [key]: next }));
    if (type === "image") return <div key={key} className={s.label}><span>{label}</span><ImageField value={saved ?? ""} onChange={put} art={art} />
      {art && <p className={s.hint}>A PNG with a see-through background looks best.</p>}</div>;
    if (type === "video") return <div key={key} className={s.label}><span>{label}</span><VideoField value={saved ?? ""} onChange={put} sample={null} empty="Showing the design's film." /></div>;
    const Box = type === "textarea" ? "textarea" : "input";
    return <div key={key} className={s.label}>
      <label htmlFor={`part-${key}`}>{label}</label>
      <Box id={`part-${key}`} className={s.input} {...(type === "textarea" && { rows: 3 })} value={saved ?? value} onChange={(e) => put(e.target.value)} />
      {isChanged(part, saved) && <button type="button" className={`${s.linkBtn} ${s.partReset}`} onClick={() => put(undefined)}>Use the design&apos;s words</button>}
    </div>;
  };
  const closeSpot = () => setSpotId("");
  const [tourUnseen] = useState(() => typeof window !== "undefined" && !tourSeen());
  const saveLabel = guided ? (own?.live ? "Publish changes" : "Save changes") : eventId ? "Save design" : "Save & Continue";
  const live = Boolean(own?.live);
  const tour = useMemo(() => makerTour({ price: PRICE, unpaid, live, saveLabel }), [unpaid, live, saveLabel]);
  const spotBox = useRef(null);
  // the cursor goes to the clicked text's field, once: typing in the form must not lose it
  useEffect(() => {
    const panel = spotBox.current;
    if (panel && window.matchMedia("(pointer: fine)").matches) (panel.querySelector("[data-first]") ?? panel.querySelector("input:not([hidden]), textarea, select"))?.focus({ preventScroll: true });
  }, [spotId, envelope]);
  // a phone shows the framed preview under the form: bring it to the top, or the fields would cover it
  const openFramedSpot = (id) => {
    setSpotId(id);
    const down = pane.current.getBoundingClientRect().top - (parseFloat(getComputedStyle(pane.current).getPropertyValue("--sg-nav")) || 0);
    if (down > window.innerHeight * 0.15) window.scrollBy({ top: down, behavior: "smooth" });
  };
  const spotPanel = spot && <section key={spot.id} className={`${s.spotPanel} ${formFont.className}`} role="dialog" aria-label={`Edit ${spot.label}`}
    onKeyDown={(e) => { if (e.key === "Escape") closeSpot(); }}
    ref={spotBox}>
    <header className={s.spotHead}><h2>{spot.event ? programRows(form.program)[spot.n]?.title ?? spot.label : spot.label}</h2>
      {spot.section && <button type="button" className={s.linkBtn} onClick={() => setSpotId(spot.section)}>All of this section</button>}
      <button type="button" className={s.envelopeBtn} onClick={closeSpot}>Done</button></header>
    <div className={s.spotFields}>
      {!spot.event && spotGroups.length === 1 && spotGroups[0].hint && <p className={s.hint}>{spotGroups[0].hint}</p>}
      {spotGroups.filter((group) => group.presets).map((group) => <div key={group.title} className={s.wide}>{presetRow(group)}</div>)}
      {choosing && closingChoice()}
      {spot.event ? <EventFields value={form.program} n={spot.n} first={spot.event} onChange={set("program")} /> : (choosing ? spotFields.filter(([key]) => !CLOSING.includes(key) || closingFields([[key]]).length) : spotFields).map(field)}
      {spotParts.map(partField)}
    </div>
  </section>;

  return <InviteShell className={s.page}>
    <aside className={`${s.formPane} ${formFont.className}`}>
      <header className={s.head}>
        <h1>{eventId ? "Wedding design" : own ? "Edit your website" : "Create your invitation"}</h1>
        <p>Type or upload on the left, and your invitation updates on the right.</p>
        <div className={s.actions}>
          {eventId || own
            ? <button type="button" className={s.reset} onClick={() => setForm(initialForm)} title="Undo changes since the last save">Undo</button>
            : <button type="button" className={s.reset} onClick={() => setForm(sampleFor(form.showcase))} title="Reset to sample">Reset</button>}
          <button type="button" data-tour-id="preview" className={s.envelopeBtn} disabled={noFilmYet || (garden && c.opening === "none")} onClick={() => { closeSpot(); setEnvelope(true); }}
            title={!garden ? "See it as your guests will" : c.opening === "none" ? "It opens straight on the invitation, as you see it here" : readyOpening || c.envelope.ready ? "Preview the opening" : "The envelope film is being made"}>Preview</button>
          {!guided && <button type="button" data-tour-id="save" className={s.envelopeBtn} disabled={publish.busy || noFilmYet} onClick={publishSite}>{publish.busy ? "Saving…" : saveLabel}</button>}
          <AdminTourController steps={tour} autoStart={tourUnseen} onSeen={markTourSeen} scrollBlock="center" triggerClassName={s.tourBtn} />
        </div>
        {guided && <>
          <div className={s.payRow} data-tour-id="save">
            <button type="button" className={s.payBtn} disabled={Boolean(publish.busy)} onClick={() => saveGuided("pay")}>
              {publish.busy === "pay" ? "Saving…" : unpaid ? `Pay ${PRICE}` : saveLabel}</button>
            {unpaid && <button type="button" className={s.draftBtn} disabled={Boolean(publish.busy)} onClick={() => saveGuided("draft")}>{publish.busy === "draft" ? "Saving draft…" : "Save draft"}</button>}
          </div>
          <p className={s.hint}>{unpaid ? "Save a draft any time. Pay when you're ready to choose your web address and publish."
            : own.live ? "Changes go live on your website straight away." : "Your changes are saved to your account."}</p>
          {unpaid && garden && !c.opening && <p className={s.hint}>{PRICE} includes the wax seal with your initials: you make it after paying.</p>}
          {noFilmYet && <p className={s.hint}>Until the seal shows {c.monogram}, your website opens without the envelope. You can also add your own opening video.</p>}
          {paidWebsite && grok.needed && !grok.status && (grok.sealsLeft > 0
            ? <button type="button" className={s.draftBtn} disabled={Boolean(publish.busy)} onClick={grok.start}>Make your {c.monogram} seal ({grok.sealsLeft} left)</button>
            : <p className={s.hint}>You have used all the seals included with your website. <a href="/contact" className={s.linkBtn}>Contact us</a> for one more.</p>)}
        </>}
        {publish.saved && <p className={s.hint} role="status">{guided ? publish.saved : "Saved — your website shows the new design."}</p>}
        {publish.error && <p className={s.error}>{publish.error}</p>}
        {grok.status && <p className={s.hint} role="status">{grok.status}</p>}
        {!guided && grok.needed && !grok.status && <p className={s.hint}>The envelope seal still shows other initials. <button type="button" className={s.linkBtn} onClick={grok.start}>Put {c.monogram} on the envelope seal</button> (one Grok image, about ₹7; the same initials are free next time).</p>}
        {grok.askCode && <input className={s.input} type="password" autoComplete="off" placeholder="Owner code for Grok (asked once)" value={grok.code} onChange={(e) => grok.setCode(e.target.value)} />}
        {grok.error && <p className={s.error}>{grok.error} {!paidWebsite && <button type="button" className={s.linkBtn} onClick={grok.retry}>Try again</button>}</p>}
      </header>
      <form onSubmit={(e) => e.preventDefault()}>
        {formGroupsFor(form.showcase).filter((group) => !(own?.live && group.fields?.[0]?.[0] === "slug")).map((group) => <fieldset key={group.title} className={s.group}>
          <legend>{group.title}</legend>
          {group.hint && <p className={s.hint}>{group.hint}</p>}
          {group.presets && presetRow(group)}
          {group.closingChoice && closingChoice()}
          {(group.closingChoice ? closingFields(group.fields) : group.fields).map(field)}
        </fieldset>)}
      </form>
    </aside>
    <main ref={pane} className={s.previewPane}>
      {/* what has no place of its own on the page */}
      <div className={`${s.spotBar} ${formFont.className}`} role="toolbar" aria-label="Also edit" data-tour-id="bar">
        <span className={s.spotHint} data-tour-id="hint">Tap any text or photo to edit</span>
        {barSpots(form.showcase, form).filter(({ keys }) => !(own?.live && keys.includes("slug"))).map(({ id, label, barLabel }) => <button key={id} type="button" data-tour-id={`bar-${id === "ready" ? "opening" : id === "opening" && !garden ? "own-opening" : id}`} aria-pressed={spotId === id} onClick={() => setSpotId(id)}>
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>{barLabel ?? label}</button>)}
      </div>
      {garden
        ? <div className={s.previewGarden}>
          <SacredGardenInvitation c={c} rsvp={rsvp} framed={false} />
          <EditPencils spots={editSpots("")} editing={spotId} onEdit={setSpotId} />
        </div>
        : <DesignFrame key={form.showcase} form={form} pencils editing={spotId} onEdit={openFramedSpot} className={s.previewFrame} />}
    </main>
    {!(envelope === true && !garden) && spotPanel}
    {envelope === true && !garden && <div className={s.fullPreview}>
      <DesignFrame form={form} cover pencils={pencils} editing={pencils ? spotId : ""} onEdit={setSpotId} />
      <div className={`${s.previewBar} ${formFont.className}`}>
        <button type="button" className={s.closePreview} aria-pressed={pencils} onClick={() => { setPencils(!pencils); closeSpot(); }}>{pencils ? "Hide pencils" : "Edit here"}</button>
        <button type="button" className={s.closePreview} onClick={() => { setEnvelope(false); setPencils(false); closeSpot(); }}>Close preview</button>
      </div>
      {spotPanel}
    </div>}
    {envelope && readyOpening && (garden || envelope === "play") && <ChosenOpening key={c.opening} c={c} music={envelope === "play" ? "" : c.music} autoPreview={envelope === "play"} onDone={() => setEnvelope(false)} />}
    {envelope && garden && !c.opening && c.envelope.ready && <SgEnvelope key={String(envelope)} autoOpen={envelope === "play" ? 0.5 : 0} video={c.envelope.video} desktopVideo={c.envelope.desktopVideo} music={(envelope === true && c.music) || undefined} monogram={c.monogram} sealTrack={c.envelope.sealTrack} sealImage={c.envelope.sealImage} tapLabel={c.envelope.tapLabel} onDone={() => setEnvelope(false)} />}
  </InviteShell>;
}
