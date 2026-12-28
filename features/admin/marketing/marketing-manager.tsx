"use client";

import { useState, useTransition } from "react";

import { StatCard } from "@/features/admin/components/stat-card";
import {
  approveProductionAction, approvePublishingAction, editMarketingPostAction, rejectMarketingPostAction, saveMarketingSettingsAction,
} from "@/features/admin/marketing/actions";
import type { MarketingDashboard, MarketingPost, MarketingPostStatus } from "@/types/marketing";

const button = "rounded-lg border border-navy-950/15 px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-navy-950/5 disabled:opacity-50";
const primary = "rounded-lg bg-navy-950 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-50";
const field = "w-full rounded-lg border border-navy-950/15 px-3 py-2 text-sm";
const card = "rounded-xl border border-navy-950/10 bg-white p-4";

const TABS = ["To approve", "Calendar", "What's new", "Results", "Budget & settings"] as const;
type Tab = (typeof TABS)[number];
const STATUS: Record<MarketingPostStatus, string> = {
  idea: "Idea", production_approved: "Being produced", ready: "Waiting for you", approved: "Approved, going to Buffer",
  scheduled: "Scheduled in Buffer", published: "Published", failed: "Failed", rejected: "Rejected",
};
const CHANNEL = { instagram: "Instagram", linkedin: "LinkedIn" } as const;

const when = (iso: string) => `${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso))} IST`;
const localInput = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 16);
const rupees = (amount: number) => `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const label = (key: string) => key.replace(/([A-Z])/g, " $1").replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());

type Run = (key: string, work: () => Promise<{ success: boolean; error?: string }>, done: string) => void;

/** Owner-only (app/admin/(dashboard)/marketing). Nothing reaches Buffer or a paid provider without an approval given here. */
export function MarketingManager({ data }: { data: MarketingDashboard }) {
  const [tab, setTab] = useState<Tab>("To approve");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [, startTransition] = useTransition();
  const run: Run = (key, work, done) => {
    setBusy(key);
    setMessage(null);
    startTransition(async () => {
      const result = await work();
      setBusy(null);
      setMessage(result.success ? { text: done } : { text: result.error ?? "Something went wrong.", error: true });
    });
  };

  const { posts, settings } = data;
  const count = (...statuses: MarketingPostStatus[]) => posts.filter((post) => statuses.includes(post.status)).length;
  const ready = posts.filter((post) => post.status === "ready");
  const paid = posts.filter((post) => post.status === "idea" && post.requires_paid_production);
  const changes = data.discoveries.filter((item) => item.change_status === "new" || item.change_status === "updated");

  return (
    <div className="space-y-6">
      {!settings.enabled && <p role="status" className="rounded-xl border border-gold-600/40 bg-gold-500/10 p-4 text-sm text-navy-950">Paused. The weekly scan is off and nothing goes to Buffer. Turn it on under Budget &amp; settings.</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Waiting for you" value={ready.length + paid.length} hint={paid.length ? `${paid.length} to approve for cost` : undefined} />
        <StatCard label="In Buffer" value={count("scheduled")} hint={count("failed") ? `${count("failed")} failed` : undefined} />
        <StatCard label="Published" value={count("published")} hint="Last 45 days" />
        <StatCard label="Spent this month" value={rupees(data.spent_inr)} hint={`${rupees(data.committed_inr)} approved of ${rupees(settings.monthly_budget_inr)}`} />
      </div>

      <div role="tablist" aria-label="Marketing sections" className="flex gap-1 overflow-x-auto">
        {TABS.map((name) => (
          <button key={name} role="tab" type="button" aria-selected={tab === name} onClick={() => setTab(name)}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ${tab === name ? "bg-navy-950 text-white" : "text-navy-700/70 hover:bg-navy-950/5 hover:text-navy-950"}`}>
            {name}{name === "What's new" && changes.length > 0 ? ` (${changes.length})` : ""}
          </button>
        ))}
      </div>
      {message && <p role={message.error ? "alert" : "status"} className={`text-sm ${message.error ? "text-red-600" : "text-green-700"}`}>{message.text}</p>}

      {tab === "To approve" && (
        <div className="space-y-6">
          {paid.length > 0 && <section className="space-y-3">
            <h2 className="font-display text-lg text-navy-950">Approve costs</h2>
            {paid.map((post) => <CostCard key={post.id} post={post} busy={busy} run={run} />)}
          </section>}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg text-navy-950">Approve posts</h2>
              {ready.length > 1 && <button type="button" className={button} disabled={busy !== null}
                onClick={() => run("all", () => approvePublishingAction(ready.map(({ id, fingerprint }) => ({ id, fingerprint }))), "All approved. They go to Buffer on the next run.")}>
                Approve all {ready.length}
              </button>}
            </div>
            {ready.length === 0 && <p className="text-sm text-navy-700/60">No posts are waiting. New drafts arrive every Monday morning.</p>}
            {ready.map((post) => <PostCard key={`${post.id}${post.fingerprint}`} post={post} busy={busy} run={run} />)}
          </section>
        </div>
      )}
      {tab === "Calendar" && <Calendar posts={posts} />}
      {tab === "What's new" && <Discoveries data={data} />}
      {tab === "Results" && <Results data={data} />}
      {tab === "Budget & settings" && <Settings data={data} busy={busy} run={run} />}
    </div>
  );
}

function Media({ post }: { post: MarketingPost }) {
  if (!post.media.length) return null;
  return (
    <ul className="flex gap-2 overflow-x-auto" aria-label="Media">
      {post.media.map((item) => (
        <li key={item.asset_id} className="shrink-0">
          {!item.url ? <span className="block rounded-lg bg-navy-950/5 p-3 text-xs">{item.type} in Buffer</span>
            : item.type === "video" ? <video src={item.url} controls preload="metadata" className="h-64 rounded-lg" />
            : item.type === "document" ? <a href={item.url} target="_blank" rel="noreferrer" className={`${button} block`}>Open the document</a>
            // eslint-disable-next-line @next/next/no-img-element -- Buffer's own file host; next/image would copy it
            : <img src={item.url} alt={item.alt ?? ""} className="h-64 rounded-lg" />}
        </li>
      ))}
    </ul>
  );
}

function Details({ post }: { post: MarketingPost }) {
  return (
    <details className="text-sm text-navy-700/80">
      <summary className="cursor-pointer font-semibold text-navy-900">Proof for each claim{post.script.length ? ", script and storyboard" : ""}</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {post.claims.map((item) => <li key={item.claim}>{item.claim} <a href={item.url} target="_blank" rel="noreferrer" className="underline">“{item.quote}”</a></li>)}
      </ul>
      {([["Script", post.script], ["Storyboard", post.storyboard]] as const).map(([name, lines]) => lines.length > 0 && (
        <div key={name} className="mt-3"><p className="font-semibold text-navy-900">{name}</p><ol className="list-decimal space-y-1 pl-5">{lines.map((line, index) => <li key={index}>{line}</li>)}</ol></div>
      ))}
    </details>
  );
}

function Reject({ post, busy, run }: { post: MarketingPost; busy: string | null; run: Run }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  if (!open) return <button type="button" className={button} onClick={() => setOpen(true)}>Reject</button>;
  return (
    <form className="flex w-full flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); run(post.id, () => rejectMarketingPostAction(post.id, note), "Rejected."); }}>
      <input aria-label="Why reject it?" placeholder="Why? The next drafts learn from this (optional)" className={`${field} min-w-0 flex-1`} value={note} onChange={(event) => setNote(event.target.value)} autoFocus />
      <button className={button} disabled={busy !== null}>Reject post</button>
      <button type="button" className={button} onClick={() => setOpen(false)}>Cancel</button>
    </form>
  );
}

function PostCard({ post, busy, run }: { post: MarketingPost; busy: string | null; run: Run }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ caption: post.caption, hashtags: post.hashtags.join(" "), time: localInput(post.scheduled_at) });
  return (
    <article className={`${card} space-y-3`}>
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-gold-600">{CHANNEL[post.channel]} · {post.format} · {when(post.scheduled_at)}</p>
        <h3 className="mt-1 text-base font-semibold text-navy-950">{post.title}</h3>
      </header>
      <Media post={post} />
      {editing ? (
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); run(post.id, () => editMarketingPostAction(post.id, form), "Saved. Check it and approve it."); }}>
          <label className="grid gap-1 text-sm font-medium">Caption<textarea required rows={8} maxLength={3000} className={field} value={form.caption} onChange={(event) => setForm({ ...form, caption: event.target.value })} /></label>
          <label className="grid gap-1 text-sm font-medium">Hashtags<input className={field} value={form.hashtags} onChange={(event) => setForm({ ...form, hashtags: event.target.value })} /></label>
          <label className="grid gap-1 text-sm font-medium">Date and time (India)<input required type="datetime-local" className={field} value={form.time} onChange={(event) => setForm({ ...form, time: event.target.value })} /></label>
          <div className="flex gap-2"><button className={primary} disabled={busy !== null}>Save</button><button type="button" className={button} onClick={() => setEditing(false)}>Cancel</button></div>
        </form>
      ) : (
        <>
          <p className="whitespace-pre-line break-words text-sm text-navy-950">{post.caption}</p>
          {post.hashtags.length > 0 && <p className="break-words text-sm text-navy-700/70">{post.hashtags.join(" ")}</p>}
          <p className="break-all text-sm">Links to <a href={post.destination_url} target="_blank" rel="noreferrer" className="underline">{post.destination_url}</a></p>
          <Details post={post} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={busy !== null} onClick={() => run(post.id, () => approvePublishingAction([{ id: post.id, fingerprint: post.fingerprint }]), "Approved. It goes to Buffer on the next run.")}>
              {busy === post.id ? "Working…" : "Approve"}
            </button>
            <button type="button" className={button} onClick={() => setEditing(true)}>Edit</button>
            <Reject post={post} busy={busy} run={run} />
          </div>
        </>
      )}
    </article>
  );
}

function CostCard({ post, busy, run }: { post: MarketingPost; busy: string | null; run: Run }) {
  return (
    <article className={`${card} space-y-3`}>
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-gold-600">{CHANNEL[post.channel]} · {post.format} · {when(post.scheduled_at)}</p>
        <h3 className="mt-1 text-base font-semibold text-navy-950">{post.title}: about {rupees(post.estimate_inr)}</h3>
      </header>
      <ul className="space-y-1 text-sm">
        {post.costs.map((cost) => <li key={`${cost.provider}${cost.item}`}>{cost.item}: {cost.quantity} {cost.unit} × ${cost.unit_cost_usd} (<a href={cost.price_source} target="_blank" rel="noreferrer" className="underline">{cost.provider} price</a>)</li>)}
      </ul>
      <Details post={post} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy !== null} onClick={() => run(post.id, () => approveProductionAction({ id: post.id, fingerprint: post.production_fingerprint }), `Approved up to ${rupees(post.estimate_inr)}.`)}>Approve up to {rupees(post.estimate_inr)}</button>
        <Reject post={post} busy={busy} run={run} />
      </div>
    </article>
  );
}

function Calendar({ posts }: { posts: MarketingPost[] }) {
  if (!posts.length) return <p className="text-sm text-navy-700/60">Nothing planned yet.</p>;
  return (
    <ul className="divide-y divide-navy-950/10 rounded-xl border border-navy-950/10 bg-white">
      {posts.map((post) => (
        <li key={post.id} className="grid gap-1 p-4 text-sm sm:grid-cols-[12rem_1fr_auto] sm:items-baseline sm:gap-4">
          <span className="text-navy-700/70">{when(post.scheduled_at)}</span>
          <span><span className="font-semibold text-navy-950">{post.title}</span> <span className="text-navy-700/70">{CHANNEL[post.channel]} {post.format}</span>
            {post.last_error && <span className="block text-red-600">{post.last_error}</span>}
            {post.rejection_note && <span className="block text-navy-700/70">Your note: {post.rejection_note}</span>}
            {post.buffer_post_id && <span className="block text-xs text-navy-700/50">Buffer post {post.buffer_post_id}</span>}
          </span>
          <span className={post.status === "failed" ? "font-semibold text-red-600" : "font-semibold text-navy-900"}>
            {post.external_url ? <a href={post.external_url} target="_blank" rel="noreferrer" className="underline">{STATUS[post.status]}</a> : STATUS[post.status]}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Discoveries({ data }: { data: MarketingDashboard }) {
  const [everything, setEverything] = useState(false);
  const report = data.reports.find((item) => item.report_type === "discovery");
  const changed = data.discoveries.filter((item) => ["new", "updated", "removed"].includes(item.change_status) || item.discovery_type === "feature");
  const shown = everything ? data.discoveries : changed;
  return (
    <div className="space-y-3">
      <p className="text-sm text-navy-700/80">{report ? `Week of ${report.week_start}: ${report.summary}` : "The website hasn't been scanned yet."}</p>
      {data.discoveries.length > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={everything} onChange={(event) => setEverything(event.target.checked)} />Show all {data.discoveries.length} pages and features</label>}
      {shown.length === 0 ? data.discoveries.length > 0 && <p className="text-sm text-navy-700/60">Nothing changed.</p> : (
        <ul className="divide-y divide-navy-950/10 rounded-xl border border-navy-950/10 bg-white">
          {shown.map((item) => (
            <li key={item.id} className="p-4 text-sm">
              <p className="font-semibold text-navy-950">{item.page_url ? <a href={item.page_url} target="_blank" rel="noreferrer" className="underline">{item.name}</a> : item.name}</p>
              <p className="text-navy-700/70">{label(item.discovery_type)} · {label(item.change_status)} · {item.deployment_status === "verified_live" ? "Checked live" : item.deployment_status === "removed" ? "No longer live" : "Not confirmed live"} · {item.last_promoted_at ? `Last promoted ${when(item.last_promoted_at)}` : item.content_status === "drafted" ? "Post drafted" : "Not promoted yet"}</p>
              {item.description && <p className="mt-1">{item.description}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Results({ data }: { data: MarketingDashboard }) {
  const reports = data.reports.filter((item) => item.report_type !== "discovery");
  const measured = data.posts.filter((post) => post.metrics);
  return (
    <div className="space-y-4">
      {reports.length === 0 && measured.length === 0 && <p className="text-sm text-navy-700/60">Results appear after the first posts are published.</p>}
      {measured.map((post) => (
        <div key={post.id} className={`${card} text-sm`}>
          <p className="font-semibold text-navy-950">{post.title} <span className="font-normal text-navy-700/70">{CHANNEL[post.channel]}</span></p>
          <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2">{Object.entries(post.metrics ?? {}).map(([name, value]) => <div key={name}><dt className="text-xs text-navy-700/60">{label(name)}</dt><dd className="font-semibold tabular-nums">{value.toLocaleString("en-IN")}</dd></div>)}</dl>
        </div>
      ))}
      {reports.map((report) => (
        <details key={`${report.week_start}${report.report_type}`} className={`${card} text-sm`}>
          <summary className="cursor-pointer font-semibold text-navy-950">{report.report_type === "seo" ? "SEO" : "Performance"}, week of {report.week_start}: <span className="font-normal">{report.summary}</span></summary>
          {Object.entries(report.data).map(([name, value]) => (
            <div key={name} className="mt-3"><p className="font-semibold">{label(name)}</p>
              {Array.isArray(value) ? <ul className="list-disc pl-5">{value.map((line, index) => <li key={index}>{String(line)}</li>)}</ul> : <p className="whitespace-pre-line">{String(value)}</p>}
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}

function Settings({ data, busy, run }: { data: MarketingDashboard; busy: string | null; run: Run }) {
  const [form, setForm] = useState(data.settings);
  const number = (key: "monthly_budget_inr" | "inr_per_usd" | "instagram_per_week" | "linkedin_per_week", name: string, step = 1) => (
    <label className="grid gap-1 text-sm font-medium text-navy-950">{name}
      <input type="number" min={0} step={step} required className={field} value={form[key]} onChange={(event) => setForm({ ...form, [key]: Number(event.target.value) })} />
    </label>
  );
  return (
    <form className={`${card} grid gap-4 sm:grid-cols-2`} onSubmit={(event) => { event.preventDefault(); run("settings", () => saveMarketingSettingsAction(form), "Settings saved."); }}>
      <label className="flex items-center gap-2 text-sm font-medium text-navy-950 sm:col-span-2">
        <input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} />Weekly marketing on
      </label>
      {number("monthly_budget_inr", "Monthly budget for paid AI (₹)")}
      {number("inr_per_usd", "Rupees per US dollar, for estimates", 0.01)}
      {number("instagram_per_week", "Instagram posts a week")}
      {number("linkedin_per_week", "LinkedIn posts a week")}
      <label className="grid gap-1 text-sm font-medium text-navy-950 sm:col-span-2">Focus for the next weeks (optional)
        <textarea rows={3} maxLength={1000} className={field} value={form.content_focus ?? ""} onChange={(event) => setForm({ ...form, content_focus: event.target.value })} />
      </label>
      <div><button className={primary} disabled={busy !== null}>Save settings</button></div>
    </form>
  );
}
