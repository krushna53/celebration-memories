"use client";

import { useState } from "react";
import { CheckCircle2, FileUp, Loader2 } from "lucide-react";

import { analyzeContactCsv, IMPORT_OUTCOME_LABELS, type ImportAnalysis, type ImportPhoto, type ImportRowOutcome } from "@/lib/mailer/csv-import";
import { MailerError } from "@/features/mailer/repository/types";
import { useMailer } from "@/features/mailer/mailer-provider";
import { emptyPermission, PermissionFields, permissionProblem, type PermissionDraft } from "@/features/mailer/components/permission-fields";
import { ErrorText, Field, inputClasses, Modal, primaryButton, secondaryButton } from "@/features/mailer/components/ui";
import { cn } from "@/lib/utils";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const PROBLEM_OUTCOMES: ImportRowOutcome[] = ["invalid_email", "missing_email", "duplicate_in_file", "duplicate_existing"];
/** Photos are fetched a few at a time: each one is a download on the server in live mode. */
const PHOTO_CONCURRENCY = 3;

interface PhotoResult {
  added: number;
  failed: (ImportPhoto & { error: string })[];
}

/** Pick a CSV → see what will happen per row → confirm → summary. */
export function CsvImportDialog({ onClose }: { onClose: () => void }) {
  const { data, run } = useMailer();
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [eventIds, setEventIds] = useState<string[]>([]);
  const [listId, setListId] = useState<string>("");
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [permission, setPermission] = useState<PermissionDraft>(emptyPermission);
  const [done, setDone] = useState<{ imported: number; unsubscribed: number; analysis: ImportAnalysis; photos: PhotoResult | null } | null>(null);
  const [photoProgress, setPhotoProgress] = useState<{ done: number; total: number } | null>(null);

  function analyze(text: string, events: string[]) {
    setAnalysis(analyzeContactCsv(text, data.contacts.map((c) => c.email), { eventIds: events }));
  }

  async function pickFile(file: File | undefined) {
    setError(null);
    setAnalysis(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError("That file is over 5MB — please split it into smaller files.");
      return;
    }
    const text = await file.text();
    setFileName(file.name);
    setCsvText(text);
    analyze(text, eventIds);
  }

  function toggleEvent(id: string) {
    const next = eventIds.includes(id) ? eventIds.filter((x) => x !== id) : [...eventIds, id];
    setEventIds(next);
    if (csvText) analyze(csvText, next);
  }

  async function confirmImport() {
    const { basis, ...rest } = permission;
    if (!analysis || !basis) return;
    const rows = analysis.toImport.map((c) => ({ ...c, permission: { ...rest, basis } }));
    setBusy(true);
    const result = await run((repo) => repo.importContacts(rows, listId || null));
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    const photos = analysis.photos.length ? await addPhotos(analysis.photos, new Map(result.value.map((c) => [c.email, c.id]))) : null;
    setBusy(false);
    setDone({ imported: result.value.length, unsubscribed: result.value.filter((c) => !c.subscribed).length, analysis, photos });
  }

  /** After the contacts exist: gives each one the picture from its Photo URL cell. One failure never stops the rest. */
  async function addPhotos(photos: ImportPhoto[], idByEmail: Map<string, string>): Promise<PhotoResult> {
    const outcome: PhotoResult = { added: 0, failed: [] };
    let finished = 0;
    setPhotoProgress({ done: 0, total: photos.length });
    const queue = [...photos];
    await run(async (repo) => {
      const worker = async () => {
        for (let photo = queue.shift(); photo; photo = queue.shift()) {
          const id = idByEmail.get(photo.email);
          try {
            if (!id) throw new MailerError("The contact wasn't imported.");
            await repo.importContactPhoto(id, photo.url);
            outcome.added += 1;
          } catch (err) {
            outcome.failed.push({ ...photo, error: err instanceof MailerError ? err.message : "Couldn't add this photo." });
          }
          finished += 1;
          setPhotoProgress({ done: finished, total: photos.length });
        }
      };
      await Promise.all(Array.from({ length: Math.min(PHOTO_CONCURRENCY, photos.length) }, worker));
    });
    setPhotoProgress(null);
    outcome.failed.sort((a, b) => a.line - b.line);
    return outcome;
  }

  if (done) {
    const skipped = done.analysis.totalRows - done.imported;
    return (
      <Modal title="Import complete" onClose={onClose}>
        <div className="flex items-start gap-3 rounded-xl bg-emerald-50 p-4">
          <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-600" size={20} />
          <div className="text-sm text-emerald-900">
            <p className="font-medium">
              {done.imported} contact{done.imported === 1 ? "" : "s"} imported from {fileName}.
            </p>
            {done.unsubscribed > 0 ? <p className="mt-0.5">{done.unsubscribed} of them had opted out, so they were added as unsubscribed and won&rsquo;t be emailed.</p> : null}
            {skipped > 0 ? <p className="mt-0.5">{skipped} row{skipped === 1 ? "" : "s"} skipped — see below.</p> : null}
            {done.photos ? (
              <p className="mt-0.5">
                {done.photos.added} photo{done.photos.added === 1 ? "" : "s"} added
                {done.photos.failed.length ? `, ${done.photos.failed.length} couldn’t be added — see below` : ""}.
              </p>
            ) : null}
          </div>
        </div>
        <SummaryGrid analysis={done.analysis} importedOverride={done.imported} />
        <ProblemRows analysis={done.analysis} />
        <PhotoProblems title="Photos not added" rows={[...(done.photos?.failed ?? []), ...done.analysis.badPhotos.map((p) => ({ ...p, error: "Not an https:// link" }))]} />
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className={primaryButton}>
            Done
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Import contacts from CSV" onClose={onClose} wide>
      <p className="text-sm text-navy-700/75">
        Needs an <strong>Email</strong> column. First Name, Last Name (or a single Name), Company and Phone are picked up too. A Public Posts
        column with &ldquo;Yes&rdquo; records who agreed to be named in public posts. A <strong>Photo URL</strong> column (an https:// link to a JPG, PNG or
        WebP) adds each person&rsquo;s picture. Invalid and duplicate emails are skipped.
      </p>

      <label className="mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold-500/40 px-4 py-8 text-center hover:border-gold-500">
        <FileUp className="text-gold-500" size={26} />
        <span className="text-sm font-medium text-navy-950">{fileName ?? "Choose a .csv file"}</span>
        <span className="text-xs text-navy-700/55">Up to 5MB</span>
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
      </label>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium text-navy-700/75">Link imported contacts to events</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {data.events.map((ev) => {
              const on = eventIds.includes(ev.id);
              return (
                <button
                  key={ev.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleEvent(ev.id)}
                  className={cn("rounded-full border px-3 py-1 text-xs", on ? "border-gold-500 bg-gold-100 text-navy-950" : "border-navy-950/12 text-navy-700/75")}
                >
                  {ev.name}
                </button>
              );
            })}
          </div>
        </div>
        <Field label="Add to list" hint="(optional)" htmlFor="imp-list">
          <select id="imp-list" className={inputClasses} value={listId} onChange={(e) => setListId(e.target.value)}>
            <option value="">— Don&rsquo;t add to a list —</option>
            {data.lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="mt-4">
        <PermissionFields idPrefix="imp-perm" value={permission} onChange={setPermission} />
        <p className="mt-1.5 text-xs text-navy-700/60">Saved with every contact in this file. If the reason differs between people, import them as separate files.</p>
      </div>

      <div className="mt-4">
        <ErrorText>{error ?? analysis?.fatalError}</ErrorText>
      </div>

      {analysis && !analysis.fatalError ? (
        <>
          <SummaryGrid analysis={analysis} />
          {analysis.photos.length ? (
            <p className="mt-3 text-xs text-navy-700/70">
              {analysis.photos.length} photo link{analysis.photos.length === 1 ? "" : "s"} found — the pictures are added right after the import.
            </p>
          ) : null}
          <ProblemRows analysis={analysis} />
          <PhotoProblems title="Photo links that will be skipped" rows={analysis.badPhotos.map((p) => ({ ...p, error: "Not an https:// link" }))} />
        </>
      ) : null}

      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button
          type="button"
          onClick={confirmImport}
          disabled={busy || !analysis || Boolean(analysis.fatalError) || analysis.toImport.length === 0 || permissionProblem(permission) !== null}
          title={permissionProblem(permission) ?? undefined}
          className={primaryButton}
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : null}
          {photoProgress ? `Adding photos ${photoProgress.done} of ${photoProgress.total}…` : <>Import {analysis && !analysis.fatalError ? analysis.toImport.length : ""} contact{analysis?.toImport.length === 1 ? "" : "s"}</>}
        </button>
      </div>
    </Modal>
  );
}

function SummaryGrid({ analysis, importedOverride }: { analysis: ImportAnalysis; importedOverride?: number }) {
  const items: [string, number, string][] = [
    ["Rows in file", analysis.totalRows, "text-navy-950"],
    [importedOverride === undefined ? "Ready to import" : "Imported", importedOverride ?? analysis.counts.imported, "text-emerald-700"],
    ["Invalid email", analysis.counts.invalid_email, "text-red-700"],
    ["Missing email", analysis.counts.missing_email, "text-red-700"],
    ["Duplicate in file", analysis.counts.duplicate_in_file, "text-amber-700"],
    ["Already a contact", analysis.counts.duplicate_existing, "text-amber-700"],
  ];
  return (
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map(([label, n, color]) => (
        <div key={label} className="rounded-xl bg-navy-950/[0.035] px-3 py-2">
          <p className="text-xs text-navy-700/60">{label}</p>
          <p className={cn("text-lg font-semibold tabular-nums", n ? color : "text-navy-700/40")}>{n}</p>
        </div>
      ))}
    </div>
  );
}

function PhotoProblems({ title, rows }: { title: string; rows: (ImportPhoto & { error: string })[] }) {
  if (rows.length === 0) return null;
  return (
    <details className="mt-3 rounded-xl border border-amber-500/30 px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium text-navy-950">
        {title} ({rows.length})
      </summary>
      <div className="mt-2 max-h-48 overflow-y-auto">
        <table className="w-full text-left text-xs">
          <tbody>
            {rows.slice(0, 200).map((r) => (
              <tr key={`${r.line}-${r.url}`} className="border-t border-navy-950/5">
                <td className="py-1.5 pr-3 text-navy-700/55">Line {r.line}</td>
                <td className="py-1.5 pr-3 text-navy-950 [overflow-wrap:anywhere]">{r.email}</td>
                <td className="py-1.5 text-navy-700/75">{r.error}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 200 ? <p className="py-1.5 text-xs text-navy-700/55">…and {rows.length - 200} more</p> : null}
      </div>
    </details>
  );
}

function ProblemRows({ analysis }: { analysis: ImportAnalysis }) {
  const problems = analysis.rows.filter((r) => PROBLEM_OUTCOMES.includes(r.outcome));
  if (problems.length === 0) return null;
  return (
    <details className="mt-3 rounded-xl border border-navy-950/10 px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium text-navy-950">Skipped rows ({problems.length})</summary>
      <div className="mt-2 max-h-48 overflow-y-auto">
        <table className="w-full text-left text-xs">
          <tbody>
            {problems.slice(0, 200).map((r) => (
              <tr key={r.line} className="border-t border-navy-950/5">
                <td className="py-1.5 pr-3 text-navy-700/55">Line {r.line}</td>
                <td className="py-1.5 pr-3 text-navy-950 [overflow-wrap:anywhere]">{r.email || "(empty)"}</td>
                <td className="py-1.5 text-navy-700/75">{IMPORT_OUTCOME_LABELS[r.outcome]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {problems.length > 200 ? <p className="py-1.5 text-xs text-navy-700/55">…and {problems.length - 200} more</p> : null}
      </div>
    </details>
  );
}
