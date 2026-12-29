"use client";

import { useState } from "react";

import { approveReelAction, newTakeAction, rejectReelAction, retryReelAction, saveReelWordsAction, scheduleReelAction } from "@/features/admin/template-reels/actions";
import { StoryboardEditor } from "@/features/admin/template-reels/storyboard-editor";
import { button, card, field, labelled, primary, rupees, type Run } from "@/features/admin/template-reels/ui";
import { REEL_PROVIDERS } from "@/lib/template-reels/providers";
import type { ReelStatus, Storyboard, TemplateReel } from "@/types/template-reels";

export const STATUS: Record<ReelStatus, string> = {
  queued: "Waiting to be made", rendering: "Being made now", review: "Waiting for you", approved: "Approved, not scheduled",
  scheduled: "Scheduled", rejected: "Rejected", failed: "Failed",
};
const POST: Record<string, string> = { approved: "Going to Buffer", scheduled: "Scheduled in Buffer", published: "Published", failed: "Buffer failed", ready: "Edited: approve it again in the Marketing Manager" };
const STYLE = { laptop: "Laptop", phone: "Phone in hand" } as const;

const when = (iso: string) => `${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso))} IST`;
/** Tomorrow at 7 PM in India, for a datetime-local field. */
const tomorrowEvening = () => `${new Date(Date.now() + 86_400_000 + 330 * 60_000).toISOString().slice(0, 10)}T19:00`;

function Words({ reel, busy, run }: { reel: TemplateReel; busy: string | null; run: Run }) {
  const [form, setForm] = useState<{ caption: string; hashtags: string } | null>(null);
  if (!form) return (
    <div className="space-y-2 text-sm">
      <p className="whitespace-pre-line break-words text-navy-950">{reel.caption}</p>
      <p className="break-words text-navy-700/70">{reel.hashtags.join(" ")}</p>
      {(reel.status === "review" || reel.status === "approved") && <button type="button" className="font-semibold underline" onClick={() => setForm({ caption: reel.caption, hashtags: reel.hashtags.join(" ") })}>Edit caption</button>}
    </div>
  );
  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); run(reel.id, () => saveReelWordsAction(reel.id, form.caption, form.hashtags), "Caption saved.", () => setForm(null)); }}>
      <label className={labelled}>Caption<textarea required rows={7} maxLength={2000} className={field} value={form.caption} onChange={(event) => setForm({ ...form, caption: event.target.value })} /></label>
      <label className={labelled}>Hashtags<textarea rows={2} className={field} value={form.hashtags} onChange={(event) => setForm({ ...form, hashtags: event.target.value })} /></label>
      <div className="flex gap-2"><button className={primary} disabled={busy !== null}>Save caption</button><button type="button" className={button} onClick={() => setForm(null)}>Cancel</button></div>
    </form>
  );
}

function Plan({ reel }: { reel: TemplateReel }) {
  const board = reel.storyboard;
  return (
    <div className="space-y-3 text-sm">
      {board && <details>
        <summary className="cursor-pointer font-semibold text-navy-900">Storyboard and voiceover</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          {board.scenes.flatMap((scene) => scene.beats?.map((beat) => <li key={beat.section}>{beat.line} <span className="text-navy-700/60">({reel.shots.find((shot) => shot.id === beat.section)?.label ?? beat.section})</span></li>)
            ?? [<li key={scene.id}>{scene.line}{scene.source === "ai" && <span className="text-navy-700/60"> (AI clip)</span>}</li>])}
        </ol>
      </details>}
      {reel.checks.length > 0 && <details open={reel.checks.some((check) => !check.ok && check.blocking)}>
        <summary className="cursor-pointer font-semibold text-navy-900">Quality checks: {reel.qa_score}%</summary>
        <ul className="mt-2 space-y-1">
          {reel.checks.map((check) => <li key={check.id} className={check.ok ? "" : check.blocking ? "text-red-600" : "text-gold-600"}>{check.ok ? "Passed" : check.blocking ? "Failed" : "Note"}: {check.label}. <span className="text-navy-700/60">{check.detail}</span></li>)}
        </ul>
      </details>}
      {reel.shots.length > 0 && <details>
        <summary className="cursor-pointer font-semibold text-navy-900">Screenshots of the real design</summary>
        <ul className="mt-2 flex gap-2 overflow-x-auto pb-2">
          {reel.shots.map((shot) => shot.url && (
            <li key={`${shot.layout}${shot.id}`} className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived link */}
              <a href={shot.url} target="_blank" rel="noreferrer"><img src={shot.url} alt={`${shot.label}, ${shot.layout}`} loading="lazy" className="h-44 rounded border border-navy-950/10" /></a>
            </li>
          ))}
        </ul>
      </details>}
    </div>
  );
}

function Decide({ reel, busy, run }: { reel: TemplateReel; busy: string | null; run: Run }) {
  const [watched, setWatched] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [time, setTime] = useState(tomorrowEvening);
  const failed = reel.checks.some((check) => check.blocking && !check.ok);
  if (note !== null) return (
    <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); run(reel.id, () => rejectReelAction(reel.id, note), "Rejected."); }}>
      <input autoFocus aria-label="Why reject it?" placeholder="Why? (optional)" maxLength={500} className={`${field} flex-1 basis-48`} value={note} onChange={(event) => setNote(event.target.value)} />
      <button className={button} disabled={busy !== null}>Reject reel</button><button type="button" className={button} onClick={() => setNote(null)}>Cancel</button>
    </form>
  );
  return (
    <div className="space-y-3">
      {reel.status === "review" && !failed && <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={watched} onChange={(event) => setWatched(event.target.checked)} />
        I watched it to the end. The hands, screen, names and sound look right.
      </label>}
      {reel.status === "review" && failed && <p className="text-sm text-red-600">A quality check failed, so this take can&rsquo;t be approved. Make a new take.</p>}
      {reel.status === "approved" && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); run(reel.id, () => scheduleReelAction(reel.id, time), "Scheduled. It goes to Buffer on the next marketing run."); }}>
          <label className={labelled}>Post on Instagram (India time)<input required type="datetime-local" className={field} value={time} onChange={(event) => setTime(event.target.value)} /></label>
          <button className={primary} disabled={busy !== null}>{busy === reel.id ? "Working…" : "Schedule"}</button>
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        {reel.status === "review" && !failed && <button type="button" className={primary} disabled={!watched || busy !== null} onClick={() => run(reel.id, () => approveReelAction(reel.id, watched), "Approved. Choose when to post it.")}>Approve</button>}
        {(reel.status === "review" || reel.status === "approved") && <button type="button" className={button} onClick={() => setNote("")}>Reject</button>}
      </div>
    </div>
  );
}

/** One style of one design version: its newest take, with the older ones behind a menu. */
export function ReelCard({ takes, aiOn, busy, run }: { takes: TemplateReel[]; aiOn: boolean; busy: string | null; run: Run }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const reel = takes.find((take) => take.id === chosen) ?? takes[0];
  if (!reel) return null;
  const making = takes.some((take) => take.status === "queued" || take.status === "rendering");
  const provider = reel.provider === "photo" ? "Our photo" : REEL_PROVIDERS[reel.provider].label;
  return (
    <article className={`${card} min-w-0 space-y-4`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-semibold text-navy-950">{STYLE[reel.style]}</h4>
          <p className="text-sm text-navy-700/70">{STATUS[reel.status]}{reel.seconds ? ` · ${reel.seconds} s · ${provider}` : ""}{reel.spent_inr > 0 ? ` · ${rupees(reel.spent_inr)}` : ""}</p>
        </div>
        {takes.length > 1 && <select aria-label="Take" className={`${field} w-auto`} value={reel.id} onChange={(event) => { setChosen(event.target.value); setEditing(false); }}>
          {takes.map((take) => <option key={take.id} value={take.id}>Take {take.take}: {STATUS[take.status]}</option>)}
        </select>}
      </header>
      {reel.video_url && <video key={reel.id} src={reel.video_url} poster={reel.cover_url ?? undefined} controls playsInline preload="none" className="mx-auto aspect-[9/16] w-full max-w-72 rounded-xl bg-navy-950" />}
      {reel.error && <p className="break-words text-sm text-red-600">{reel.error}</p>}
      {reel.status === "failed" && <button type="button" className={primary} disabled={busy !== null || making} onClick={() => run(reel.id, () => retryReelAction(reel.id), "Back in the queue.")}>Try again</button>}
      {reel.review_note && <p className="text-sm text-navy-700/70">Your note: {reel.review_note}</p>}
      {reel.post && <p className={`text-sm ${reel.post.status === "failed" ? "text-red-600" : "text-navy-950"}`}>
        {reel.post.external_url ? <a href={reel.post.external_url} target="_blank" rel="noreferrer" className="underline">{POST[reel.post.status] ?? reel.post.status}</a> : POST[reel.post.status] ?? reel.post.status}, {when(reel.post.scheduled_at)}
        {reel.post.last_error && ` (${reel.post.last_error})`}
      </p>}
      {editing && reel.storyboard ? <StoryboardEditor key={`e${reel.id}`} reel={reel as TemplateReel & { storyboard: Storyboard }} aiOn={aiOn} busy={busy} run={run} close={() => setEditing(false)} /> : reel.video_url && (
        <>
          <Decide key={`${reel.id}${reel.status}`} reel={reel} busy={busy} run={run} />
          <Words key={`w${reel.id}`} reel={reel} busy={busy} run={run} />
          <Plan reel={reel} />
          <div className="flex flex-wrap gap-2 border-t border-navy-950/10 pt-3">
            <button type="button" className={button} disabled={making} onClick={() => setEditing(true)}>Edit scenes</button>
            <button type="button" className={button} disabled={busy !== null || making} onClick={() => run(reel.id, () => newTakeAction(reel.id, null), "A new version is in the queue.")}>Remake with a new look</button>
          </div>
        </>
      )}
    </article>
  );
}
