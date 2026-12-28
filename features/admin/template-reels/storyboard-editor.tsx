"use client";

import { useState } from "react";

import { newTakeAction } from "@/features/admin/template-reels/actions";
import { button, field, labelled, primary, type Run } from "@/features/admin/template-reels/ui";
import { CTAS, HOOKS, REEL_CAMERAS, REEL_PLATES, storyboardProblem } from "@/lib/template-reels/storyboard";
import type { ReelCamera, ReelMusic, ReelScene, Storyboard, TemplateReel } from "@/types/template-reels";

const SCENE = { hook: "Opening line", reveal: "Invitation opens", showcase: "Website sections", end: "Call to action" } as const;

/** Edits the plan of a reel. Saving makes a new take; the current video stays as it is. */
export function StoryboardEditor({ reel, aiOn, busy, run, close }: { reel: TemplateReel & { storyboard: Storyboard }; aiOn: boolean; busy: string | null; run: Run; close: () => void }) {
  const [board, setBoard] = useState(reel.storyboard);
  const change = (part: Partial<Storyboard>) => setBoard({ ...board, ...part });
  const setScene = (id: ReelScene["id"], part: Partial<ReelScene>) => change({ scenes: board.scenes.map((scene) => (scene.id === id ? { ...scene, ...part } : scene)) });
  // Hook and call to action are also their scenes' lines.
  const setWords = (id: "hook" | "end", line: string) => setBoard({
    ...board, ...(id === "hook" ? { hook: line } : { cta: line }), scenes: board.scenes.map((scene) => (scene.id === id ? { ...scene, line } : scene)),
  });
  const problem = storyboardProblem(board);
  const sections = reel.shots.filter((shot) => shot.layout === (reel.style === "laptop" ? "desktop" : "mobile") && shot.id !== "hero");
  const beats = board.scenes.find((scene) => scene.id === "showcase")?.beats ?? [];
  const setBeat = (section: string, line: string | null) => {
    const lines = new Map(beats.map((beat) => [beat.section, beat.line]));
    if (line === null) lines.delete(section);
    else lines.set(section, line);
    // Page order, so the reel only ever scrolls down.
    setScene("showcase", { beats: sections.filter((shot) => lines.has(shot.id)).map((shot) => ({ section: shot.id, line: lines.get(shot.id)! })) });
  };
  const redo = (scene: ReelScene) => aiOn && (scene.id === "hook" || scene.id === "reveal") && (
    <span className="flex flex-wrap items-center gap-3 text-sm font-normal">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={scene.source === "ai"} onChange={(event) => setScene(scene.id, { source: event.target.checked ? "ai" : "photo" })} />Moving AI clip
      </label>
      {scene.source === "ai" && <button type="button" className="font-semibold underline" onClick={() => setScene(scene.id, { take: scene.take + 1 })}>
        {scene.take > (reel.storyboard.scenes.find((one) => one.id === scene.id)?.take ?? 1) ? "A new clip will be bought" : "Buy a new clip for this scene"}
      </button>}
    </span>
  );

  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); run(reel.id, () => newTakeAction(reel.id, board), "Saved. The new take is in the queue.", close); }}>
      {board.scenes.map((scene) => scene.id === "showcase" ? (
        <fieldset key={scene.id} className="grid gap-2 sm:col-span-2">
          <legend className="text-sm font-medium text-navy-950">{SCENE.showcase}</legend>
          {sections.map((shot) => {
            const beat = beats.find((one) => one.section === shot.id);
            return (
              <div key={shot.id} className="grid gap-1 sm:grid-cols-[13rem_1fr] sm:items-center">
                <label className="flex min-w-0 items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(beat)} onChange={(event) => setBeat(shot.id, event.target.checked ? "" : null)} /><span className="truncate">{shot.label}</span></label>
                {beat && <input aria-label={`Line for ${shot.label}`} required maxLength={90} className={field} value={beat.line} onChange={(event) => setBeat(shot.id, event.target.value)} />}
              </div>
            );
          })}
        </fieldset>
      ) : (
        <div key={scene.id} className={`grid content-start gap-1 ${scene.id === "reveal" ? "sm:col-span-2" : ""}`}>
          <label className={labelled}>{SCENE[scene.id]}
            <input required maxLength={90} className={field} value={scene.line} list={scene.id === "reveal" ? undefined : `${reel.id}-${scene.id}`}
              onChange={(event) => (scene.id === "hook" || scene.id === "end" ? setWords(scene.id, event.target.value) : setScene(scene.id, { line: event.target.value }))} />
          </label>
          {scene.id !== "reveal" && <datalist id={`${reel.id}-${scene.id}`}>{(scene.id === "hook" ? HOOKS : CTAS)[board.language].map((line) => <option key={line} value={line} />)}</datalist>}
          {redo(scene)}
        </div>
      ))}
      <label className={labelled}>Person and place
        <select className={field} value={board.plate} onChange={(event) => change({ plate: event.target.value })}>
          {Object.entries(REEL_PLATES).filter(([, plate]) => plate.style === board.style).map(([key, plate]) => <option key={key} value={key}>{plate.label} · {plate.person}</option>)}
        </select>
      </label>
      <label className={labelled}>Camera
        <select className={field} value={board.camera} onChange={(event) => change({ camera: event.target.value as ReelCamera })}>{Object.entries(REEL_CAMERAS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
      </label>
      <label className={labelled}>Music
        <select className={field} value={board.music} onChange={(event) => change({ music: event.target.value as ReelMusic })}><option value="cinematic">Gentle and cinematic</option><option value="celebration">Bright celebration</option><option value="none">No music</option></select>
      </label>
      <label className={labelled}>Length (seconds)
        <input type="number" required min={15} max={25} className={field} value={board.seconds} onChange={(event) => change({ seconds: Number(event.target.value) })} />
      </label>
      {problem && <p role="status" className="text-sm text-red-600 sm:col-span-2">{problem}</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className={primary} disabled={busy !== null || Boolean(problem) || board === reel.storyboard}>Make a new take</button>
        <button type="button" className={button} onClick={close}>Cancel</button>
      </div>
    </form>
  );
}
