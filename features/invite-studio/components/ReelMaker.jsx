"use client";
import { BookHeart, LayoutTemplate, Sparkles } from "lucide-react";
import { WI } from "@/features/invite-studio/lib/routes.mjs";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReelCanvas, { useReelInput } from "@/features/invite-studio/components/ReelCanvas";
import Thumb, { cardThumbJob } from "@/features/invite-studio/components/Thumb";
import { ColorwayDots, DRAFT_KEY, Segmented, SiteFooter, SiteHeader, download, readSavedDetails } from "@/features/invite-studio/components/ui";
import { designFromDef, designOf, designsFor, findDesign, traditionOf, wordingFor } from "@/features/invite-studio/lib/designs";
import { DEMO_DETAILS, EVENT_ORDER, EVENT_PRESETS, FONT_PAIRS, } from "@/features/invite-studio/lib/invite-design";
import { generateMusic, musicStyleFor, prepareUploadedMusic } from "@/features/invite-studio/lib/music";
import { REEL_KINDS, defaultJourney, findReelTemplate, reelDesign, reelDuration } from "@/features/invite-studio/lib/reels";
import { fileToDataUrl } from "@/features/invite-studio/lib/share";
import useStudioPurchase, { PurchaseNote } from "@/features/invite-studio/components/StudioPurchase";
import SocialShareActions from "@/features/invite-studio/components/SocialShareActions";
import AiVideoSetup from "@/features/invite-studio/components/AiVideoSetup";
import { reelDownloadPrice } from "@/features/invite-studio/lib/plans";
import { AdminTourController } from "@/features/admin/tour/admin-tour-controller";
const COLOR_FIELDS = [
    { key: "deep", label: "Background" }, { key: "sky", label: "Highlight" }, { key: "accent", label: "Gold & title" }, { key: "flower", label: "Flowers" }, { key: "text", label: "Text" },
];
const COMPOSITIONS = [
    { id: "classic", label: "Classic" }, { id: "monogram", label: "Monogram crest" }, { id: "weds", label: "Big names" }, { id: "dateblock", label: "Date block" }, { id: "grand", label: "Grand" },
];
const PARTICLES = [
    { id: "petals", label: "Rose petals" }, { id: "marigold", label: "Marigold" }, { id: "sparkles", label: "Sparkles" },
    { id: "bokeh", label: "Fairy glow" }, { id: "confetti", label: "Confetti" }, { id: "none", label: "None" },
];
const INTROS = [{ id: "bloom", label: "Light bloom" }, { id: "curtain", label: "Curtain opening" }, { id: "petal-burst", label: "Petal burst" }];
const MAX_PHOTOS = 6;
// The reel maker's walkthrough (same spotlight tour as the wedding editor), one per way of making a reel.
// Each is shown once per browser and can be replayed from "Take the Tour".
const TOUR_SEEN_KEYS = { templates: "em-reel-maker-tour-seen", ai: "em-reel-maker-ai-tour-seen", story: "em-reel-maker-story-tour-seen" };
const SOURCE_STEP = { href: "source", title: "Choose how to make your reel", description: "Start from a ready reel template, upload your own couple photo for an AI video, or turn your love story into a reel." };
const SHARED_END = [
    { href: "details", title: "Your details", description: "Add the bride's and groom's names, the title, date, time, venue and a note for guests. They appear on the reel and you can change them any time." },
    { href: "music", title: "Music", description: "Pick built-in music, upload your own song and choose where it starts, or go without music." },
];
function reelTour(source, needs) {
    if (source === "ai" || source === "story") {
        const story = source === "story";
        return [
            SOURCE_STEP,
            { href: "ai-upload", title: story ? "Already have a story video?" : "Already have a video?", description: "Optional: upload a video you already have to edit its text, add music or combine it with other clips. No credits are used." },
            ...(story
                ? [{ href: "ai-story", title: "Write your story", description: "Tell how you met and the moments that mattered, or start from the example. Each scene becomes part of one story video." }]
                : [{ href: "ai-style", title: "Wedding style and ceremony", description: "Choose your wedding style and the ceremony to film. Outfits, rituals and places below change to match." }]),
            { href: "ai-photo", title: "Your couple photo", description: "Upload a clear photo of the two of you (JPG, PNG or WebP, under 3 MB). Uploading does not start a paid generation." },
            ...(story ? [] : [{ href: "ai-scenes", title: "Your ceremony scenes", description: "Each ceremony gets its own action, setting and outfits. Edit, reorder or add scenes. These build the prompt; no credits are used yet." }]),
            { href: "ai-settings", title: "Video settings", description: "Pick the video model, resolution and length (up to 15 seconds). They decide the credits shown before you generate." },
            { href: "ai-review", title: "Review credits, then generate", description: "You always see the estimated credits first. The video is generated only after you confirm." },
            ...SHARED_END,
            { href: "preview", title: "Live preview", description: "Your generated video plays here on a phone, with your names, dates and music on top." },
            { href: "download", title: "Save and download", description: "Download your finished reel as a 9:16 MP4 for WhatsApp and Instagram, or save it to your gallery. Lettering, text and quality options are just above." },
        ];
    }
    return [
        SOURCE_STEP,
        { href: "style", title: "Pick a reel style", description: "Each style tells your story differently: a classic invite, a photo story or your whole wedding journey. The preview restarts with it." },
        { href: "design", title: "Design and colours", description: "Choose the ceremony and a design, then a colour option. Fine-tune the colours, layout, lettering, floating details and the opening." },
        SHARED_END[0],
        ...(needs === "photos" ? [{ href: "photos", title: "Your photos", description: "Add up to 6 photos. Each one gets about 3 seconds with a slow zoom and a caption. Portrait photos look best." }] : []),
        ...(needs === "events" ? [{ href: "functions", title: "Your functions", description: "Tick the functions to include and set each one's date, time and venue. Each gets its own scene in the reel." }] : []),
        SHARED_END[1],
        { href: "preview", title: "Live preview", description: "Exactly how your reel plays on a phone. Replay it, pause it or turn the sound on." },
        { href: "download", title: "Download and share", description: "When it looks right, download the reel as a 9:16 MP4 for WhatsApp, Instagram Reels and Stories, then share it from here." },
    ];
}
function readTourSeen(source) {
    if (typeof window === "undefined") return true;
    try { return localStorage.getItem(TOUR_SEEN_KEYS[source]) === "1"; }
    catch { return true; }
}
function markTourSeen(source) {
    try { localStorage.setItem(TOUR_SEEN_KEYS[source], "1"); }
    catch { /* storage blocked */ }
}
const REEL_SOURCES = [
  { id: "templates", label: "Reel templates", Icon: LayoutTemplate },
  { id: "ai", label: "Upload my own · AI video", Icon: Sparkles },
  { id: "story", label: "Create your own story", Icon: BookHeart },
];
// Each source has its own address, so a story link opens straight into "Create your own story".
const SOURCE_PATHS = { templates: `${WI}/reels/create`, ai: `${WI}/reels/create?source=ai`, story: `${WI}/create/story` };
export default function ReelMaker({ initialSource = "templates" }) {
    const [aiPreviewHost, setAiPreviewHost] = useState(null);
    const [reelSource, setReelSource] = useState(initialSource);
    // The tour waits until ?source= has been read, so the right mode's tour starts (not a flash of another).
    const [modeReady, setModeReady] = useState(false);
    const isAiSource = reelSource !== "templates";
    const [tpl, setTpl] = useState(null);
    const [kind, setKind] = useState("classic");
    const [design, setDesign] = useState(() => designFromDef(designsFor("wedding")[1], 1));
    const [details, setDetails] = useState(DEMO_DETAILS);
    const [events, setEvents] = useState(() => defaultJourney(["haldi", "mehndi", "sangeet", "wedding", "reception"], DEMO_DETAILS.date, DEMO_DETAILS.venue));
    const [photos, setPhotos] = useState([]);
    const [playing, setPlaying] = useState(true);
    const [restartKey, setRestartKey] = useState(0);
    const [muted, setMuted] = useState(true);
    const [musicChoice, setMusicChoice] = useState("auto");
    const [songFile, setSongFile] = useState(null);
    const [songOffset, setSongOffset] = useState(0);
    // Optional end of the uploaded song (seconds); the segment then repeats from the start offset for longer reels.
    const [songEnd, setSongEnd] = useState(0);
    const [music, setMusic] = useState(null);
    const [exporting, setExporting] = useState(null);
    const [exportError, setExportError] = useState("");
    const [downloadedFile, setDownloadedFile] = useState(null);
    const abortRef = useRef(null);
    useEffect(() => {
        const source = new URLSearchParams(window.location.search).get("source");
        if (["ai", "story"].includes(source)) setReelSource(source);
        setModeReady(true);
        const saved = readSavedDetails();
        // carry over only the couple's names, date and venue — wording comes from the chosen design
        const base = saved?.brideName
            ? { ...DEMO_DETAILS, brideName: saved.brideName, groomName: saved.groomName, date: saved.date || DEMO_DETAILS.date, time: saved.time || DEMO_DETAILS.time, venue: saved.venue || DEMO_DETAILS.venue, city: saved.city || DEMO_DETAILS.city }
            : DEMO_DETAILS;
        const t = findReelTemplate(new URLSearchParams(window.location.search).get("reel"));
        if (t) {
            const td = reelDesign(t, Number(new URLSearchParams(window.location.search).get("cw") ?? t.colorway) || 0);
            setTpl(t);
            setKind(t.kind);
            setDesign(td);
            setDetails({ ...base, ...wordingFor(td) });
            setEvents(defaultJourney(t.journey ?? ["haldi", "mehndi", "sangeet", "wedding", "reception"], base.date, base.venue));
        }
        else {
            setDetails({ ...base, ...wordingFor(design) });
            setEvents(defaultJourney(["haldi", "mehndi", "sangeet", "wedding", "reception"], base.date, base.venue));
        }
    }, []);
    // share names/date with the card studio
    useEffect(() => {
        const id = setTimeout(() => {
            try {
                const raw = localStorage.getItem(DRAFT_KEY);
                const d = raw ? JSON.parse(raw) : {};
                localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, details: { ...(d.details ?? {}), brideName: details.brideName, groomName: details.groomName, date: details.date, time: details.time, venue: details.venue, city: details.city } }));
            }
            catch { /* storage blocked */ }
        }, 800);
        return () => clearTimeout(id);
    }, [details.brideName, details.groomName, details.date, details.time, details.venue, details.city]);
    const photoSrcs = useMemo(() => photos.map((p) => p.src), [photos]);
    const photoVersion = JSON.stringify(photoSrcs);
    useEffect(() => { setDownloadedFile(null); }, [photoVersion, musicChoice, songOffset, songEnd, songFile]);
    const duration = reelDuration(kind, events.length, photos.length);
    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                if (musicChoice === "none")
                    return setMusic(null);
                if (musicChoice === "upload") {
                    if (!songFile)
                        return setMusic(null);
                    const buf = await prepareUploadedMusic(songFile, songOffset, songEnd > songOffset ? songEnd - songOffset : (isAiSource ? null : duration));
                    if (alive)
                        setMusic(buf);
                    return;
                }
                const style = musicChoice === "auto" ? (kind === "cinematic" || kind === "journey" ? "festive" : musicStyleFor(design.event)) : musicChoice;
                const buf = await generateMusic(style, duration);
                if (alive)
                    setMusic(buf);
            }
            catch {
                if (alive)
                    setMusic(null);
            }
        })();
        return () => { alive = false; };
    }, [musicChoice, songFile, songOffset, songEnd, isAiSource, design.event, kind, duration]);
    const preset = EVENT_PRESETS[design.event];
    const currentDef = designOf(design);
    const colorwayIndex = currentDef.colorways.findIndex((c) => JSON.stringify(c.palette) === JSON.stringify(design.palette));
    function chooseDesign(def) {
        const prev = wordingFor(design);
        const next = wordingFor({ event: def.event, scene: def.id });
        setDetails((d) => ({
            ...d,
            title: d.title === prev.title || !d.title ? next.title : d.title,
            hostLine: d.hostLine === prev.hostLine || !d.hostLine ? next.hostLine : d.hostLine,
            message: d.message === prev.message || !d.message ? next.message : d.message,
            blessing: d.blessing === prev.blessing || d.blessing === undefined ? next.blessing : d.blessing,
        }));
        setDesign((d) => ({ ...designFromDef(def, 0), showPhoto: d.showPhoto, intro: d.intro }));
        setTpl(null);
        restart();
        invalidate();
    }
    function changeSource(value) {
        setReelSource(value);
        try {
            const keep = new URLSearchParams(window.location.search);
            keep.delete("source");
            const extra = keep.toString(), path = SOURCE_PATHS[value];
            window.history.replaceState(null, "", path + (extra ? (path.includes("?") ? "&" : "?") + extra : ""));
        }
        catch { /* history blocked */ }
        if (value !== "templates") { setPlaying(false); setMuted(true); }
    }
    const restart = () => { setPlaying(true); setRestartKey((k) => k + 1); };
    const invalidate = () => { setDownloadedFile(null); };
    const updateDetails = (k, v) => { setDetails((d) => ({ ...d, [k]: v })); invalidate(); };
    const updateDesign = (patch) => { setDesign((d) => ({ ...d, ...patch })); invalidate(); };
    function chooseKind(k) { setKind(k); setTpl(null); restart(); invalidate(); }
    function chooseEvent(k) {
        const prev = wordingFor(design);
        const next = EVENT_PRESETS[k];
        setDetails((d) => ({
            ...d,
            title: d.title === prev.title || !d.title ? next.title : d.title,
            hostLine: d.hostLine === prev.hostLine || !d.hostLine ? next.hostLine : d.hostLine,
            message: d.message === prev.message || !d.message ? next.message : d.message,
            blessing: d.blessing === prev.blessing || d.blessing === undefined ? wordingFor({ event: k, scene: designsFor(k)[0].id }).blessing : d.blessing,
        }));
        setDesign((d) => ({ ...designFromDef(designsFor(k)[0]), showPhoto: d.showPhoto }));
        restart();
        invalidate();
    }
    function toggleEvent(k, on) {
        setEvents((list) => {
            if (!on)
                return list.filter((e) => e.kind !== k);
            const added = defaultJourney([k], details.date, details.venue)[0];
            return EVENT_ORDER.flatMap((kk) => (kk === k ? [added] : list.filter((e) => e.kind === kk)));
        });
        invalidate();
    }
    const updateEvent = (k, patch) => { setEvents((list) => list.map((e) => (e.kind === k ? { ...e, ...patch } : e))); invalidate(); };
    async function addPhotos(files) {
        if (!files)
            return;
        const room = MAX_PHOTOS - photos.length;
        const picked = Array.from(files).filter((f) => f.type.startsWith("image/")).slice(0, room);
        const srcs = await Promise.all(picked.map((f) => fileToDataUrl(f, 1080, 1920, 0.82)));
        setPhotos((p) => [...p, ...srcs.map((src) => ({ src }))]);
        restart();
        invalidate();
    }
    const input = useReelInput({ kind, design, details, events, photoSrcs });
    async function downloadVideo() {
        setExportError("");
        setDownloadedFile(null);
        setExporting(0);
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        let completed = false;
        try {
            const { exportReelVideo } = await import("@/features/invite-studio/lib/export-video");
            const { blob, ext } = await exportReelVideo(input, music, (p) => setExporting(p), { signal: ctrl.signal });
            const filename = `${details.brideName}-${details.groomName}-${kind}-reel.${ext}`.replace(/\s+/g, "-").toLowerCase();
            download(blob, filename);
            setDownloadedFile(new File([blob], filename, { type: blob.type || (ext === "mp4" ? "video/mp4" : "video/webm") }));
            setExporting(1);
            completed = true;
        }
        catch (e) {
            if (e.name !== "AbortError")
                setExportError(e instanceof Error ? e.message : "Export failed");
        }
        finally {
            if (completed) window.setTimeout(() => setExporting(null), 450);
            else setExporting(null);
        }
    }
    const needs = REEL_KINDS[kind].needs;
    const reelPrice = reelDownloadPrice(kind, currentDef.id);
    // Back from Cashfree's own page: the reel is not kept across pages, so open the design that was bought.
    const purchase = useStudioPurchase({ maker: "reel", format: "video", design: currentDef.id, kind }, reelPrice.amount, (bought) => {
        const def = findDesign(bought.design);
        if (def) chooseDesign(def);
        if (REEL_KINDS[bought.kind]) setKind(bought.kind);
    });
    const tourSteps = useMemo(() => reelTour(reelSource, needs), [reelSource, needs]);
    // Read when the mode changes (the controller remounts per mode), so each mode's tour plays once.
    const tourUnseen = useMemo(() => !readTourSeen(reelSource), [reelSource]);
    return (<main className={isAiSource ? "studio ai-reel-page" : "studio"}>
      <SiteHeader active={`${WI}/reels`}/>
      <section className="hero compact">
        <p className="eyebrow">{reelSource === "story" ? "YOUR JOURNEY STORY" : tpl ? "REEL TEMPLATE" : "REEL MAKER"}</p>
        <h1>{reelSource === "story" ? <>Turn your love story into <em>a video.</em></> : tpl ? <>{tpl.name}, <em>with your story.</em></> : <>Make your own <em>video reel.</em></>}</h1>
        <p>{reelSource === "story" ? "Tell us how you met, the moments that mattered and where they happened. We turn them into a 9:16 story reel for WhatsApp, Instagram Reels and Stories." : "Fill in your details and the reel is generated automatically. Download it as a 9:16 MP4 for WhatsApp, Instagram Reels and Stories."}</p>
        {modeReady && <div className="reel-tour-trigger"><AdminTourController key={reelSource} steps={tourSteps} autoStart={tourUnseen} onSeen={() => markTourSeen(reelSource)} scrollBlock="center"
          triggerClassName="tour-trigger" /></div>}
        {tpl && <p className="template-banner">Started from the <b>{tpl.name}</b> reel template · <a href={`${WI}/reels#reel-templates`}>Change template</a></p>}
      </section>

      <section className="reel-source-picker" data-tour-id="source" aria-label="Choose how to create your reel">
        <div id="reel-source-tabs" className="source-tabs" role="radiogroup" aria-label="Reel source">
          {REEL_SOURCES.map(({ id, label, Icon }) => <button type="button" key={id} role="radio" aria-checked={reelSource === id} className={reelSource === id ? "source-tab on" : "source-tab"} onClick={() => changeSource(id)}>
            <Icon size={16} aria-hidden="true" />{label}
          </button>)}
        </div>
        <p className="hint">{isAiSource ? "Upload your couple photo, choose the animation settings and review the credits before generation." : "Choose a ready design, or upload your own couple photo for an AI video."}</p>
      </section>
      <div className="studio-grid">
        <div className="studio-form">
          {isAiSource && <AiVideoSetup mode={reelSource === "story" ? "story" : "wedding"} onModeChange={mode => changeSource(mode === "story" ? "story" : "ai")} onRestoreReel={saved=>{if(saved?.details)setDetails(saved.details);if(saved?.sharedEvents)setEvents(saved.sharedEvents);if(saved?.musicSettings){setMusicChoice(saved.musicSettings.choice || "none");setSongOffset(saved.musicSettings.offset || 0);setSongEnd(saved.musicSettings.end || 0);setSongFile(saved.musicSettings.file || null);}}} editorProps={{ details, events, music,musicSettings:{choice:musicChoice,offset:songOffset,end:songEnd,file:songFile} }} renderEditor={editor => aiPreviewHost ? createPortal(editor, aiPreviewHost) : null} />}
          {!isAiSource && <>
          <section className="step">
            <header data-tour-id="style"><span className="num">01</span><div><small>THE STORYLINE</small><h2>Reel style</h2></div></header>
            <div className="kind-grid">
              {Object.keys(REEL_KINDS).map((k) => (<button type="button" key={k} className={kind === k ? "on" : ""} onClick={() => chooseKind(k)} aria-pressed={kind === k}>
                  <b>{REEL_KINDS[k].label}</b><small>{REEL_KINDS[k].blurb}</small>
                </button>))}
            </div>
          </section>

          <section className="step">
            <header data-tour-id="design"><span className="num">02</span><div><small>DESIGN WITH COLOUR OPTIONS</small><h2>Ceremony, design & colours</h2></div></header>
            <Segmented label="Ceremony" value={design.event} onChange={chooseEvent} options={EVENT_ORDER.map((k) => ({ id: k, label: EVENT_PRESETS[k].label }))}/>
            <div className="sub-label">{preset.label.toUpperCase()} DESIGNS</div>
            <div className="design-grid">
              {designsFor(design.event).map((d) => (<button type="button" key={d.id} className={`design-card ${currentDef.id === d.id ? "on" : ""}`} onClick={() => chooseDesign(d)} aria-pressed={currentDef.id === d.id}>
                  <Thumb cacheKey={`card:${d.id}:0:${details.brideName}:${details.groomName}:${details.date}`} make={cardThumbJob(designFromDef(d, 0), details)} alt={d.name}/>
                  <b>{d.name}</b>
                  <small>{traditionOf(d)}</small>
                </button>))}
            </div>
            <div className="sub-label">COLOUR OPTIONS FOR “{currentDef.name.toUpperCase()}”</div>
            <ColorwayDots size="lg" colorways={currentDef.colorways} value={colorwayIndex} onChange={(i) => updateDesign({ palette: { ...currentDef.colorways[i].palette } })}/>
            <div className="sub-label">FINE-TUNE ANY COLOUR</div>
            <div className="color-row">
              {COLOR_FIELDS.map((f) => (<label key={f.key}><input type="color" value={design.palette[f.key]} onChange={(e) => updateDesign({ palette: { ...design.palette, [f.key]: e.target.value } })}/><span>{f.label}</span></label>))}
            </div>
            <div className="sub-label">LAYOUT STYLE</div>
            <Segmented label="Layout style" value={design.composition ?? "classic"} onChange={(v) => updateDesign({ composition: v })} options={COMPOSITIONS}/>
            <div className="sub-label">BLESSING LINE AT THE TOP</div>
            <div className="blessing-row">
              <Segmented label="Blessing line" value={design.blessing ? "on" : "off"} onChange={(v) => updateDesign({ blessing: v === "on" })} options={[{ id: "on", label: "Show" }, { id: "off", label: "Hide" }]}/>
              {design.blessing && <input className="blessing-input" aria-label="Blessing text" maxLength={60} value={details.blessing ?? ""} onChange={(e) => updateDetails("blessing", e.target.value)} placeholder="॥ श्री गणेशाय नमः ॥"/>}
            </div>
            <div className="sub-label">LETTERING</div>
            <Segmented label="Lettering" value={design.fonts} onChange={(v) => updateDesign({ fonts: v })} options={Object.keys(FONT_PAIRS).map((k) => ({ id: k, label: FONT_PAIRS[k].label }))}/>
            <div className="sub-label">FLOATING DETAILS</div>
            <Segmented label="Particles" value={design.particles} onChange={(v) => updateDesign({ particles: v })} options={PARTICLES}/>
            {kind === "classic" && (<><div className="sub-label">OPENING</div><Segmented label="Opening" value={design.intro} onChange={(v) => { updateDesign({ intro: v }); restart(); }} options={INTROS}/></>)}
          </section>

          </>}
          <section className="step">
            <header data-tour-id="details"><span className="num">03</span><div><small>THE PEOPLE & THE PLAN</small><h2>Tell your story</h2></div></header>
            <div className="fields two">
              <label className="field">BRIDE<input maxLength={40} value={details.brideName} onChange={(e) => updateDetails("brideName", e.target.value)}/></label>
              <label className="field">GROOM<input maxLength={40} value={details.groomName} onChange={(e) => updateDetails("groomName", e.target.value)}/></label>
            </div>
            <label className="field">NAMES IN YOUR LANGUAGE (OPTIONAL)<input maxLength={40} value={details.nativeNames ?? ""} onChange={(e) => updateDetails("nativeNames", e.target.value)} placeholder="e.g. आरोही संग रेयांश"/></label>
            <div className="fields two">
              <label className="field">TITLE<input maxLength={30} value={details.title} onChange={(e) => updateDetails("title", e.target.value)}/></label>
              <label className="field">OPENING LINE<input maxLength={70} value={details.hostLine} onChange={(e) => updateDetails("hostLine", e.target.value)}/></label>
            </div>
            <div className="fields two">
              <label className="field">DATE<input type="date" value={details.date} onChange={(e) => updateDetails("date", e.target.value)}/></label>
              <label className="field">TIME<input type="time" value={details.time} onChange={(e) => updateDetails("time", e.target.value)}/></label>
            </div>
            <div className="fields two">
              <label className="field">VENUE<input maxLength={70} value={details.venue} onChange={(e) => updateDetails("venue", e.target.value)}/></label>
              <label className="field">CITY<input maxLength={50} value={details.city} onChange={(e) => updateDetails("city", e.target.value)}/></label>
            </div>
            <label className="field">NOTE FOR GUESTS<textarea rows={2} maxLength={160} value={details.message} onChange={(e) => updateDetails("message", e.target.value)}/></label>

          </section>

          {needs === "photos" && (<section className="step">
              <header data-tour-id="photos"><span className="num">04</span><div><small>PHOTO STORY</small><h2>Your photos</h2></div></header>
              <p className="hint">Add up to {MAX_PHOTOS} photos. Each one gets about 3 seconds with a slow cinematic zoom and a caption. Portrait photos look best.</p>
              <input type="file" accept="image/*" multiple disabled={photos.length >= MAX_PHOTOS} onChange={(e) => { void addPhotos(e.target.files); e.currentTarget.value = ""; }}/>
              {photos.length > 0 && (<div className="photo-grid">
                  {photos.map((p, i) => (<div key={i} className="photo-item">
                      <img src={p.src} alt={`Photo ${i + 1}`}/>
                      <div className="photo-tools">
                        <button type="button" disabled={i === 0} onClick={() => setPhotos((list) => { const n = [...list]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} aria-label="Move earlier">←</button>
                        <button type="button" onClick={() => setPhotos((list) => list.filter((_, j) => j !== i))} aria-label="Remove photo">×</button>
                      </div>
                    </div>))}
                </div>)}
              {photos.length === 0 && <p className="hint small">Until you add photos, the preview uses sample scenes.</p>}
            </section>)}

          {!isAiSource && needs === "events" && (<section className="step">
              <header data-tour-id="functions"><span className="num">04</span><div><small>WEDDING JOURNEY</small><h2>Your functions</h2></div></header>
              <p className="hint">Tick the functions to include. Each gets its own scene with date, time and venue.</p>
              <div className="events-list">
                {EVENT_ORDER.map((k) => {
                const ev = events.find((e) => e.kind === k);
                return (<div key={k} className={`event-row ${ev ? "on" : ""}`}>
                      <label className="check"><input type="checkbox" checked={!!ev} onChange={(e) => toggleEvent(k, e.target.checked)}/> <b>{EVENT_PRESETS[k].title}</b></label>
                      {ev && (<div className="event-fields">
                          <input type="date" value={ev.date} onChange={(e) => updateEvent(k, { date: e.target.value })} aria-label={`${EVENT_PRESETS[k].label} date`}/>
                          <input type="time" value={ev.time} onChange={(e) => updateEvent(k, { time: e.target.value })} aria-label={`${EVENT_PRESETS[k].label} time`}/>
                          <input value={ev.venue} maxLength={60} onChange={(e) => updateEvent(k, { venue: e.target.value })} placeholder="Venue" aria-label={`${EVENT_PRESETS[k].label} venue`}/>
                        </div>)}
                    </div>);
            })}
              </div>
            </section>)}

          <section className="step">
            <header data-tour-id="music"><span className="num">{needs === "photos" || (needs === "events" && !isAiSource) ? "05" : "04"}</span><div><small>SOUNDTRACK</small><h2>Music</h2></div></header>
            <Segmented label="Music" value={musicChoice} onChange={setMusicChoice} options={[{ id: "auto", label: "Auto" }, { id: "calm", label: "Soft santoor" }, { id: "festive", label: "Festive dhol" }, { id: "upload", label: "My song" }, { id: "none", label: "No music" }]}/>
            {musicChoice === "upload" && (<div className="fields two">
                <label className="field">SONG FILE (MP3/M4A)<input type="file" accept="audio/*" onChange={(e) => setSongFile(e.target.files?.[0] ?? null)}/></label>
                <label className="field">START FROM (SECONDS)<input type="number" min={0} max={600} value={songOffset} onChange={(e) => setSongOffset(Number(e.target.value) || 0)}/></label>
                <label className="field">END AT (SECONDS, OPTIONAL)<input type="number" min={0} max={900} step="0.1" value={songEnd || ""} placeholder="e.g. 67 for 1:07" onChange={(e) => setSongEnd(Number(e.target.value) || 0)}/></label>
              </div>)}
            {isAiSource && <p className="hint small">Selected music replaces the original AI video audio in the phone preview and downloaded reel. Tap Sound on to listen. Audio changes use no API credits; Open / save generated MP4 keeps the original provider audio.</p>}
            <p className="hint small">Built-in music is generated in your browser and free to use. Only upload songs you have the rights to share.</p>
          </section>
        </div>

        <aside className={`studio-preview ${isAiSource ? "ai-preview" : ""}`}>
          <div className="preview-sticky">
            <div ref={setAiPreviewHost} style={{display: isAiSource ? "block" : "none"}} />
            {!isAiSource && <>
            <p className="preview-label">LIVE PREVIEW · {REEL_KINDS[kind].label.toUpperCase()} · {Math.round(duration)}s</p>
            <div className="phone" data-tour-id="preview">
              <ReelCanvas kind={kind} design={design} details={details} events={events} photoSrcs={photoSrcs} playing={playing} restartKey={restartKey} music={music} muted={muted} protect marked={!purchase.paid} className="invite-canvas"/>
            </div>
            <div className="preview-actions">
              <button type="button" onClick={restart}>↻ Replay</button>
              <button type="button" onClick={() => setPlaying((p) => !p)}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
              <button type="button" onClick={() => { setMuted((m) => !m); setRestartKey((k) => k + 1); }}>{muted ? "🔇 Sound off" : "🔊 Sound on"}</button>
            </div>
            <div className="download-box" data-tour-id="download">
              {exporting !== null ? (<div className="progress"><div style={{ width: `${Math.round(exporting * 100)}%` }}/><span>Making your reel… {Math.round(exporting * 100)}%</span>{exporting < 1 && <button type="button" className="link" onClick={() => abortRef.current?.abort()}>Cancel</button>}</div>) : (<><button type="button" className="primary pay-download" disabled={!!purchase.busy} onClick={() => purchase.buy(downloadVideo)}>{purchase.paid ? "↓ Download reel" : <>Pay ₹{reelPrice.amount.toLocaleString("en-IN")} &amp; Download</>}</button><PurchaseNote purchase={purchase}>{reelPrice.name} plan · MP4 · 9:16 HD</PurchaseNote></>)}
              {purchase.dialog}
              {exportError && <p className="error">{exportError}</p>}
              {downloadedFile && exporting === null && <SocialShareActions key={`${downloadedFile.name}:${downloadedFile.lastModified}`} file={downloadedFile} type="invitation reel" />}
            </div>
            </>}
          </div>
        </aside>
      </div>
      <SiteFooter />
    </main>);
}
