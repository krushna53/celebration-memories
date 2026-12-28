"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { StatCard } from "@/features/admin/components/stat-card";
import { approveDesignAction, saveReelSettingsAction } from "@/features/admin/template-reels/actions";
import { ReelCard } from "@/features/admin/template-reels/reel-card";
import { button, card, field, labelled, primary, rupees, type Run } from "@/features/admin/template-reels/ui";
import { clipPlan, REEL_PROVIDERS } from "@/lib/template-reels/providers";
import type { ReelStatus, TemplateReelDashboard, TemplateReelSettings } from "@/types/template-reels";

const TABS = ["Reels", "Designs", "Settings"] as const;
type Tab = (typeof TABS)[number];

/** Owner-only (app/admin/(dashboard)/template-reels). */
export function TemplateReels({ data }: { data: TemplateReelDashboard }) {
  const [tab, setTab] = useState<Tab>(data.versions.length ? "Reels" : "Designs");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [, startTransition] = useTransition();
  const run: Run = (key, work, done, after) => {
    setBusy(key);
    setMessage(null);
    startTransition(async () => {
      const result = await work();
      setBusy(null);
      setMessage(result.success ? { text: done } : { text: result.error ?? "Something went wrong.", error: true });
      if (result.success) after?.();
    });
  };
  const { settings, reels, month } = data;
  const count = (...statuses: ReelStatus[]) => reels.filter((reel) => statuses.includes(reel.status)).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Waiting for you" value={count("review")} hint={count("failed") ? `${count("failed")} failed` : undefined} />
        <StatCard label="In the queue" value={count("queued", "rendering")} />
        <StatCard label="Made this month" value={month.reels} hint={`Limit ${settings.monthly_reel_limit}`} />
        <StatCard label="Spent this month" value={rupees(month.spent_inr)} hint={`Budget ${rupees(settings.monthly_budget_inr)}`} />
      </div>
      {!data.marketing_on && count("scheduled") > 0 && <p role="status" className="rounded-xl border border-gold-600/40 bg-gold-500/10 p-4 text-sm text-navy-950">
        Scheduled reels are waiting: the <Link href="/admin/marketing" className="underline">AI Marketing Manager</Link> is paused, and it is what sends them to Buffer.
      </p>}
      <div role="tablist" aria-label="Template reel sections" className="flex gap-1">
        {TABS.map((name) => (
          <button key={name} role="tab" type="button" aria-selected={tab === name} onClick={() => setTab(name)}
            className={`rounded-lg px-3 py-2 text-sm font-semibold ${tab === name ? "bg-navy-950 text-white" : "text-navy-700/70 hover:bg-navy-950/5 hover:text-navy-950"}`}>{name}</button>
        ))}
      </div>
      {message && <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-red-600" : "text-green-700"}`}>{message.text}</p>}
      {tab === "Reels" && <Reels data={data} busy={busy} run={run} />}
      {tab === "Designs" && <Designs data={data} busy={busy} run={run} />}
      {tab === "Settings" && <Settings data={data} busy={busy} run={run} />}
    </div>
  );
}

interface TabProps { data: TemplateReelDashboard; busy: string | null; run: Run }

function Reels({ data, busy, run }: TabProps) {
  const [design, setDesign] = useState("");
  const names = new Map(data.versions.map((version) => [version.template_id, version.name]));
  const shown = data.versions.filter((version) => !design || version.template_id === design);
  if (!names.size) return <p className="text-sm text-navy-700/60">No reels yet. Approve a design to make its first two.</p>;
  return (
    <div className="space-y-8">
      {names.size > 1 && <label className={`${labelled} max-w-xs`}>Design
        <select className={field} value={design} onChange={(event) => setDesign(event.target.value)}><option value="">All designs</option>{[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      </label>}
      {shown.map((version) => {
        const takes = data.reels.filter((reel) => reel.version_id === version.id).sort((a, b) => b.take - a.take);
        return (
          <section key={version.id} className="space-y-3">
            <div>
              <h3 className="font-display text-lg text-navy-950">{version.name}, version {version.version}</h3>
              <p className="break-all text-sm text-navy-700/60">{version.template_id} · {version.config.bride} &amp; {version.config.groom} · <a href={version.preview_path} target="_blank" rel="noreferrer" className="underline">Open the design</a></p>
            </div>
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {(["laptop", "phone"] as const).map((style) => <ReelCard key={style} takes={takes.filter((reel) => reel.style === style)} aiOn={data.settings.provider !== "photo"} busy={busy} run={run} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const STATE = { new: "No reels yet", changed: "Changed since its reels were made", current: "Reels made" } as const;

function Designs({ data, busy, run }: TabProps) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-navy-700/80">Approving a design saves a version of it and queues a laptop reel and a phone reel.</p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.designs.map((design) => (
          <li key={design.template_id} className={`${card} flex flex-col gap-3`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail of our own file */}
            <img src={design.image} alt="" loading="lazy" className="h-40 w-full rounded-lg bg-navy-950/5 object-cover object-top" />
            <div className="flex-1">
              <h3 className="font-semibold text-navy-950">{design.name}</h3>
              <p className={`text-sm ${design.state === "changed" ? "text-gold-600" : "text-navy-700/70"}`}>{STATE[design.state]} · <a href={design.preview_path} target="_blank" rel="noreferrer" className="underline">Preview</a></p>
            </div>
            <button type="button" className={design.state === "current" ? button : primary} disabled={busy !== null}
              onClick={() => run(design.template_id, () => approveDesignAction(design.template_id, design.state === "current"), `${design.name}: two reels are in the queue.`)}>
              {busy === design.template_id ? "Working…" : design.state === "current" ? "Make a new version" : "Approve and make 2 reels"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Settings({ data, busy, run }: TabProps) {
  const [form, setForm] = useState<TemplateReelSettings>(data.settings);
  const set = (part: Partial<TemplateReelSettings>) => setForm({ ...form, ...part });
  const provider = form.provider === "photo" ? null : REEL_PROVIDERS[form.provider];
  // The two scenes that can move are about 3 and 5 seconds long.
  const clips = form.provider === "photo" ? 0 : [3, 5].reduce((sum, seconds) => sum + clipPlan(form.provider as keyof typeof REEL_PROVIDERS, form.model, form.quality, seconds).usd, 0) * data.inr_per_usd;
  const paid = form.provider !== "photo" || form.voice !== "none";
  return (
    <form className={`${card} grid gap-4 sm:grid-cols-2`} onSubmit={(event) => { event.preventDefault(); run("settings", () => saveReelSettingsAction(form), "Settings saved. They apply to reels made from now on."); }}>
      <label className={labelled}>First two scenes
        <select className={field} value={form.provider} onChange={(event) => set({ provider: event.target.value as TemplateReelSettings["provider"], model: null })}>
          <option value="photo">Our photos with camera movement (free)</option>
          {Object.entries(REEL_PROVIDERS).map(([key, one]) => <option key={key} value={key}>{one.label} clips (paid)</option>)}
        </select>
      </label>
      {provider ? <label className={labelled}>Model
        <select className={field} value={form.model ?? Object.keys(provider.models)[0]} onChange={(event) => set({ model: event.target.value })}>{Object.entries(provider.models).map(([key, model]) => <option key={key} value={key}>{model.label}</option>)}</select>
      </label> : <span className="hidden sm:block" />}
      {provider && <label className={labelled}>Clip quality
        <select className={field} value={form.quality} onChange={(event) => set({ quality: event.target.value as TemplateReelSettings["quality"] })}><option>720p</option><option>1080p</option></select>
      </label>}
      {provider && <p className="self-end text-sm text-navy-700/80">About {rupees(clips)} a reel at the <a href={provider.docs} target="_blank" rel="noreferrer" className="underline">provider&rsquo;s price</a>. The reel maker needs {provider.keyName}.</p>}
      <label className={labelled}>Voiceover
        <select className={field} value={form.voice} onChange={(event) => set({ voice: event.target.value as TemplateReelSettings["voice"], voice_id: null })}><option value="none">Subtitles only (free)</option><option value="elevenlabs">ElevenLabs, Indian English (paid)</option><option value="openai">OpenAI (paid)</option></select>
      </label>
      {form.voice === "none" ? <span className="hidden sm:block" /> : <label className={labelled}>Voice ID (optional)
        <input className={field} maxLength={100} placeholder="Our usual voice" value={form.voice_id ?? ""} onChange={(event) => set({ voice_id: event.target.value })} />
      </label>}
      <label className={labelled}>Language
        <select className={field} value={form.language} onChange={(event) => set({ language: event.target.value as TemplateReelSettings["language"] })}><option>English</option><option>Hinglish</option></select>
      </label>
      <label className={labelled}>Length (seconds)<input type="number" required min={15} max={25} className={field} value={form.seconds} onChange={(event) => set({ seconds: Number(event.target.value) })} /></label>
      <label className={labelled}>Most reels a month<input type="number" required min={0} max={500} className={field} value={form.monthly_reel_limit} onChange={(event) => set({ monthly_reel_limit: Number(event.target.value) })} /></label>
      <label className={labelled}>Monthly budget (₹)<input type="number" required min={0} max={100000} className={field} value={form.monthly_budget_inr} onChange={(event) => set({ monthly_budget_inr: Number(event.target.value) })} /></label>
      {paid && form.monthly_budget_inr === 0 && <p role="status" className="text-sm text-gold-600 sm:col-span-2">Paid clips and voices need a budget. At ₹0, reels that use them will fail.</p>}
      <div><button className={primary} disabled={busy !== null}>Save settings</button></div>
    </form>
  );
}
