"use client";

import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { Download, Loader2, RotateCcw, Share2, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { orderReelAction, saveReelDetailsAction } from "@/features/ai-wedding-reels/actions";
import { ReelPlayer } from "@/features/ai-wedding-reels/reel-player";
import { CASHFREE_SDK, useCashfree } from "@/features/consultation/use-cashfree";
import {
  getReel, hasSampleNames, parseReelDetails, REEL_LIMITS, reelPriceLabel, switchReelLang,
  type Reel, type ReelDetails, type ReelLang, type ReelSceneDetails,
} from "@/lib/ai-wedding-reels";
import { cn } from "@/lib/utils";

// The margin keeps a focused field clear of the reel above it on phones.
const field = "scroll-mt-[calc(30vh+7rem)] scroll-mb-24 w-full rounded-lg bg-white px-3 py-2.5 text-base text-navy-950 ring-1 ring-navy-950/35 focus:outline-none focus:ring-2 focus:ring-gold-600";
const draftKey = (slug: string) => `em_ai_reel_${slug}`;
const madeKey = (token: string) => `em_ai_reel_made_${token}`;

/** What a paid order adds: saving, and the finished video. */
export interface PaidOrder { token: string; editable: boolean }

function TextField({ label, value, onChange, max, type = "text", placeholder }: { label: string; value: string; onChange: (v: string) => void; max?: number; type?: "text" | "date" | "time"; placeholder?: string }) {
  return (
    <label className="grid gap-1.5 text-sm text-navy-950">{label}
      <input type={type} value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={field} />
    </label>
  );
}

/**
 * The reel beside its details; the picture follows whichever part is being
 * edited. Before paying the details stay in this browser only.
 */
export function ReelEditor({ slug, initial, paid }: { slug: string; initial?: ReelDetails; paid?: PaidOrder }) {
  const reel = getReel(slug);
  return reel ? <Editor reel={reel} initial={initial ?? reel.sample.en} paid={paid} /> : null;
}

function Editor({ reel, initial, paid }: { reel: Reel; initial: ReelDetails; paid?: PaidOrder }) {
  const [details, setDetails] = useState(initial);
  const [show, setShow] = useState<{ scene: string; at: number } | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (paid) return;
    if (!loaded.current) {
      loaded.current = true;
      try {
        const draft = parseReelDetails(reel, JSON.parse(localStorage.getItem(draftKey(reel.slug)) ?? "null"));
        if (draft.success) setDetails(draft.data);
      } catch { /* storage is blocked or the draft is broken: keep the sample */ }
      return;
    }
    try { localStorage.setItem(draftKey(reel.slug), JSON.stringify(details)); } catch { /* storage is blocked */ }
  }, [details, paid, reel]);

  const set = <K extends keyof ReelDetails>(key: K) => (value: ReelDetails[K]) => setDetails((d) => ({ ...d, [key]: value }));
  const setScene = (id: string, change: Partial<ReelSceneDetails>) => setDetails((d) => {
    const scene = d.scenes[id];
    return scene ? { ...d, scenes: { ...d.scenes, [id]: { ...scene, ...change } } } : d;
  });
  const view = (scene: string) => () => setShow((now) => (now?.scene === scene ? now : { scene, at: Date.now() }));
  const locked = paid ? !paid.editable : false;
  const firstScene = reel.scenes[0]?.id ?? "";

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-14">
      {/* On a phone the reel stays in view, smaller, above the fields. */}
      <div className={`${paid ? "lg:sticky" : "sticky top-16"} z-10 -mx-4 bg-ivory-50 px-4 py-3 sm:mx-0 sm:px-0 lg:top-24 lg:self-start lg:py-0`}>
        <ReelPlayer reel={reel} details={details} show={show} watermark={!paid} className="mx-auto h-[30vh] w-auto lg:h-auto lg:w-full" />
      </div>

      <div className="min-w-0 space-y-10">
        {paid ? <Finish reel={reel} details={details} order={paid} /> : null}
        <fieldset disabled={locked} className="space-y-10">
          <legend className="sr-only">Your details</legend>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div role="group" aria-label="Language of the reel" className="flex rounded-full bg-white p-1 ring-1 ring-navy-950/20">
              {([["en", "English"], ["hi", "हिन्दी"]] as [ReelLang, string][]).map(([lang, label]) => (
                <button key={lang} type="button" aria-pressed={details.lang === lang} onClick={() => setDetails((d) => switchReelLang(reel, d, lang))} className={cn("min-h-10 rounded-full px-4 text-sm", details.lang === lang ? "bg-navy-950 text-ivory-50" : "text-navy-950")}>{label}</button>
              ))}
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm text-navy-950">
              <input type="checkbox" checked={details.music} onChange={(e) => set("music")(e.target.checked)} className="h-5 w-5 accent-navy-950" />Music
            </label>
            {paid ? null : (
              <button type="button" onClick={() => setDetails(reel.sample[details.lang])} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-navy-700 underline underline-offset-2">
                <RotateCcw size={14} aria-hidden="true" />Start again with the sample
              </button>
            )}
          </div>

          <section onFocus={view(firstScene)}>
            <h2 className="font-display text-2xl text-navy-950">The couple</h2>
            <p className="mt-1 text-sm text-navy-700">You can type in any language.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <TextField label="First name on the reel" value={details.first} onChange={set("first")} max={REEL_LIMITS.name} />
              <TextField label="Second name on the reel" value={details.second} onChange={set("second")} max={REEL_LIMITS.name} />
              <TextField label="Word between the names" value={details.joiner} onChange={set("joiner")} max={REEL_LIMITS.joiner} />
              <TextField label="Invitation line" value={details.intro} onChange={set("intro")} max={REEL_LIMITS.line} />
              <TextField label="Wedding date" type="date" value={details.date} onChange={set("date")} />
              <TextField label="City" value={details.city} onChange={set("city")} max={REEL_LIMITS.name} />
            </div>
          </section>

          {reel.scenes.map((scene) => {
            const d = details.scenes[scene.id];
            if (!d) return null;
            return (
              <section key={scene.id} onFocus={view(scene.id)}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-2xl text-navy-950">{scene.label}</h2>
                  {scene.optional ? (
                    <label className="flex min-h-11 items-center gap-2 text-sm text-navy-950">
                      <input type="checkbox" checked={d.on} onChange={(e) => setScene(scene.id, { on: e.target.checked })} className="h-5 w-5 accent-navy-950" />Show this scene
                    </label>
                  ) : null}
                </div>
                {d.on ? (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <TextField label={scene.message ? "First line" : "Name of the function"} value={d.title} onChange={(title) => setScene(scene.id, { title })} max={REEL_LIMITS.title} />
                    <TextField label={scene.message ? "Second line" : "Small line, such as the dress code"} value={d.note} onChange={(note) => setScene(scene.id, { note })} max={REEL_LIMITS.line} />
                    {scene.message ? null : (
                      <>
                        <TextField label="Date" type="date" value={d.date} onChange={(date) => setScene(scene.id, { date })} />
                        <TextField label="Time" type="time" value={d.time} onChange={(time) => setScene(scene.id, { time })} />
                        <div className="sm:col-span-2"><TextField label="Venue" value={d.venue} onChange={(venue) => setScene(scene.id, { venue })} max={REEL_LIMITS.venue} /></div>
                      </>
                    )}
                  </div>
                ) : null}
              </section>
            );
          })}

          <section onFocus={view("card")}>
            <h2 className="font-display text-2xl text-navy-950">Closing card</h2>
            <p className="mt-1 text-sm text-navy-700">Shows the names and wedding date again, with these details. Leave a box empty to hide it.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <TextField label="Wedding time" type="time" value={details.time} onChange={set("time")} />
              <TextField label="RSVP name or number (optional)" value={details.contact} onChange={set("contact")} max={REEL_LIMITS.line} />
              <div className="sm:col-span-2"><TextField label="Wedding venue" value={details.venue} onChange={set("venue")} max={REEL_LIMITS.venue} /></div>
              <TextField label="Closing line" value={details.closing} onChange={set("closing")} max={REEL_LIMITS.line} />
              <TextField label="From" value={details.families} onChange={set("families")} max={REEL_LIMITS.line} />
            </div>
          </section>
        </fieldset>

        {paid ? null : <Checkout reel={reel} details={details} />}
      </div>
    </div>
  );
}

function Checkout({ reel, details }: { reel: Reel; details: ReelDetails }) {
  const [ready, setReady] = useState(false);
  const { busy, error, setError, pay } = useCashfree();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (hasSampleNames(reel, details)) return setError("This still has the sample couple's names. Please add yours first.");
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    void pay(() => orderReelAction({ slug: reel.slug, details, name: text("name"), email: text("email"), phone: text("phone") }));
  }

  return (
    <form onSubmit={submit} className="rounded-2xl bg-white p-6 ring-1 ring-navy-950/10 sm:p-8">
      <Script src={CASHFREE_SDK} onReady={() => setReady(true)} onError={() => setError("The payment page couldn't load. Please refresh and try again.")} />
      <h2 className="font-display text-2xl text-navy-950">Get this reel for {reelPriceLabel}</h2>
      <p className="mt-2 text-sm text-navy-700">Download it straight after paying: a full HD vertical MP4 with no watermark. You can change the details and download it again for 30 days.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm text-navy-950">Your name<input name="name" required minLength={2} maxLength={100} autoComplete="name" className={field} /></label>
        <label className="grid gap-1.5 text-sm text-navy-950">Mobile number<input name="phone" type="tel" required maxLength={25} autoComplete="tel" className={field} /></label>
        <label className="grid gap-1.5 text-sm text-navy-950 sm:col-span-2">Email, for your receipt and a link back to your reel<input name="email" type="email" required maxLength={200} autoComplete="email" className={field} /></label>
      </div>
      {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
      <Button type="submit" size="lg" disabled={busy || !ready} className="mt-6">
        {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}{busy ? "Opening payment…" : `Pay ${reelPriceLabel}`}
      </Button>
      <p className="mt-3 flex items-start gap-2 text-sm text-navy-700">
        <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>You pay once, on Cashfree&rsquo;s secure page. Check your spellings in the preview first. See our <Link href="/refund-policy" className="underline underline-offset-2">refund policy</Link>.</span>
      </p>
    </form>
  );
}

function Finish({ reel, details, order }: { reel: Reel; details: ReelDetails; order: PaidOrder }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(JSON.stringify(details));
  const [saving, setSaving] = useState(false);
  const [video, setVideo] = useState<{ url: string; file: File; of: string } | null>(null);
  const job = useRef<AbortController | null>(null);
  const now = JSON.stringify(details);
  const changed = saved !== now;

  useEffect(() => () => job.current?.abort(), []);
  // The first visit after paying goes straight to the download. Later visits may be to change something.
  const start = useRef(make);
  useEffect(() => {
    let made = true;
    try { made = localStorage.getItem(madeKey(order.token)) !== null; } catch { /* storage is blocked: wait for the button */ }
    if (made) return;
    const timer = setTimeout(() => void start.current(), 300);
    return () => clearTimeout(timer);
  }, [order.token]);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url); }, [video]);

  async function save(): Promise<boolean> {
    if (!order.editable || !changed) return true;
    setSaving(true);
    setError(null);
    const result = await saveReelDetailsAction(order.token, details).catch(() => ({ success: false as const, error: "Couldn't save. Please check your connection." }));
    setSaving(false);
    if (!result.success) {
      setError(result.error);
      return false;
    }
    setSaved(now);
    return true;
  }

  async function make() {
    if (!(await save())) return;
    const controller = new AbortController();
    job.current = controller;
    setProgress(0);
    setError(null);
    try {
      const { makeReelMp4 } = await import("@/features/ai-wedding-reels/make-mp4");
      const blob = await makeReelMp4(reel, details, setProgress, controller.signal);
      const file = new File([blob], `${reel.slug}-wedding-reel.mp4`, { type: "video/mp4" });
      setVideo({ url: URL.createObjectURL(file), file, of: now });
      try { localStorage.setItem(madeKey(order.token), "1"); } catch { /* storage is blocked */ }
    } catch (err) {
      if (!controller.signal.aborted) {
        console.error("[ai-reels] couldn't make the video", err);
        setError(err instanceof Error && err.name === "ReelExportError" ? err.message : "The video couldn't be made. Please try again, or open this link on another device.");
      }
    } finally {
      setProgress(null);
    }
  }

  const ready = video && video.of === now ? video : null;
  const canShare = ready && typeof navigator.canShare === "function" && navigator.canShare({ files: [ready.file] });
  return (
    <div className="rounded-2xl bg-white p-6 ring-1 ring-navy-950/10 sm:p-8">
      <h2 className="font-display text-2xl text-navy-950">{ready ? "Your reel is ready" : progress !== null ? "Making your reel" : video ? "Update your video" : "Get your video"}</h2>
      <p className="mt-2 text-sm text-navy-700">
        {ready ? "No watermark, full HD. Watch it once before you send it." : progress !== null || !video ? "It's made on this device, without the watermark, and can take a few minutes. Keep this page open until it finishes." : "You've changed the details, so make the video again to include them."}
      </p>
      {ready ? <video src={ready.url} controls playsInline className="mt-5 aspect-[9/16] w-full max-w-64 rounded-xl bg-navy-950" /> : null}
      <div className="mt-5 flex flex-wrap gap-3">
        {ready ? (
          <>
            <Button asChild size="lg"><a href={ready.url} download={ready.file.name}><Download size={18} aria-hidden="true" />Download</a></Button>
            {canShare ? <Button size="lg" variant="outline" onClick={() => void navigator.share({ files: [ready.file] }).catch(() => undefined)}><Share2 size={18} aria-hidden="true" />Share</Button> : null}
          </>
        ) : progress === null ? (
          <Button size="lg" disabled={saving} onClick={() => void make()}>Make my video</Button>
        ) : (
          <Button size="lg" variant="outline" onClick={() => job.current?.abort()}>Cancel</Button>
        )}
        {order.editable && changed && progress === null ? <Button size="lg" variant="outline" disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save changes"}</Button> : null}
      </div>
      {progress !== null ? (
        <div className="mt-5">
          <progress value={progress} max={1} aria-label="Making your video" className="h-2 w-full accent-gold-600" />
          <p className="mt-1 text-sm text-navy-700">{Math.round(progress * 100)}% done</p>
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
    </div>
  );
}
