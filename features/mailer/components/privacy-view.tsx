"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";

import { isValidEmail, normalizeEmail } from "@/lib/mailer/email";
import { personExportIsEmpty } from "@/lib/mailer/privacy";
import { useMailer } from "@/features/mailer/mailer-provider";
import { ErasePersonDialog } from "@/features/mailer/components/erase-person-dialog";
import { PublicPostsCard } from "@/features/mailer/components/public-posts-card";
import { RetentionCard } from "@/features/mailer/components/retention-card";
import { Card, EmptyState, ErrorText, Field, inputClasses, primaryButton, SearchInput, secondaryButton } from "@/features/mailer/components/ui";

const PAGE_SIZE = 50;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Answers a person's request (send me my data / delete me / stop emailing me) in one place. */
export function PrivacyView() {
  const { data, run } = useMailer();
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [erasing, setErasing] = useState<string | null>(null);
  const [blockEmail, setBlockEmail] = useState("");
  const [blockError, setBlockError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const person = normalizeEmail(email);
  const valid = isValidEmail(person);
  const optOuts = [...(data.optOuts ?? [])].reverse();
  const shown = optOuts.filter((o) => o.email.includes(query.trim().toLowerCase()));
  const unrecorded = data.contacts.filter((c) => !c.permission).length;

  /** Fetches everything held about them; null (with a message) when there's nothing. */
  async function lookUp() {
    setBusy(true);
    setMessage(null);
    setError(null);
    const result = await run((repo) => repo.exportPerson(person));
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return null;
    }
    if (personExportIsEmpty(result.value)) {
      setMessage(`Nothing is held about ${person}.`);
      return null;
    }
    return result.value;
  }

  async function download() {
    const found = await lookUp();
    if (!found) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(found, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `personal-data-${person.replace(/[^a-z0-9]+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage("Downloaded. Check that the request really came from this person before you send it.");
  }

  async function startErase() {
    if (await lookUp()) setErasing(person);
  }

  async function block(e: React.FormEvent) {
    e.preventDefault();
    const result = await run((repo) => repo.addDoNotEmail(blockEmail));
    setBlockError(result.ok ? null : result.error);
    if (result.ok) setBlockEmail("");
  }

  return (
    <div className="space-y-5">
      <Card>
        <h2 className="font-display text-xl text-navy-950">Handle a person&rsquo;s request</h2>
        <p className="mt-1 text-sm text-navy-700/70">Someone wants a copy of their data, or wants it deleted. Works for people you&rsquo;ve already removed from contacts too.</p>
        <Field label="Their email address" htmlFor="p-email" className="mt-4 max-w-md">
          <input id="p-email" type="email" className={inputClasses} value={email} onChange={(e) => { setEmail(e.target.value); setMessage(null); }} />
        </Field>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!valid || busy} onClick={download} className={primaryButton}>
            <Download size={15} /> Download their data
          </button>
          <button type="button" disabled={!valid || busy} onClick={startErase} className={secondaryButton}>
            <Trash2 size={15} /> Delete their data
          </button>
        </div>
        <p role="status" className="mt-3 text-sm text-navy-700/80 empty:hidden">
          {message}
        </p>
        <ErrorText>{error}</ErrorText>
      </Card>

      <Card>
        <h2 className="font-display text-xl text-navy-950">
          Do-not-email list <span className="font-sans text-sm text-navy-700/55">({optOuts.length})</span>
        </h2>
        <p className="mt-1 text-sm text-navy-700/70">
          Everyone who unsubscribed, plus addresses that bounced or marked an email as spam. They stay here even if you delete them, and importing them again won&rsquo;t email them. To start again when someone asks, add or edit them in Contacts.
        </p>
        <form onSubmit={block} className="mt-4 flex max-w-md flex-wrap items-end gap-2">
          <Field label="Add an address" htmlFor="p-block" className="min-w-[200px] flex-1">
            <input id="p-block" type="email" className={inputClasses} value={blockEmail} onChange={(e) => setBlockEmail(e.target.value)} />
          </Field>
          <button type="submit" disabled={!blockEmail.trim()} className={secondaryButton}>
            Add
          </button>
        </form>
        <div className="mt-2">
          <ErrorText>{blockError}</ErrorText>
        </div>
        {optOuts.length === 0 ? (
          <EmptyState title="Nobody has opted out" />
        ) : (
          <>
            {optOuts.length > 10 ? <SearchInput value={query} onChange={setQuery} placeholder="Search addresses..." className="mt-3 max-w-md" /> : null}
            <ul className="mt-3 divide-y divide-navy-950/5 rounded-xl border border-navy-950/[0.07]">
              {shown.slice(0, limit).map((o) => (
                <li key={o.email} className="flex flex-wrap justify-between gap-x-4 px-3 py-2 text-sm">
                  <span className="text-navy-950 [overflow-wrap:anywhere]">{o.email}</span>
                  <span className="text-navy-700/60">
                    {o.reason === "bounced" ? "bounced" : o.reason === "complaint" ? "marked as spam" : "since"} {day(o.at)}
                  </span>
                </li>
              ))}
            </ul>
            {shown.length > limit ? (
              <button type="button" onClick={() => setLimit((n) => n + PAGE_SIZE)} className={`${secondaryButton} mt-3`}>
                Show more ({shown.length - limit} left)
              </button>
            ) : null}
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-xl text-navy-950">Permission records</h2>
        <p className="mt-1 text-sm text-navy-700/80">
          {data.contacts.length === 0
            ? "No contacts yet."
            : unrecorded === 0
              ? "Every contact has a recorded reason for being emailed."
              : `${unrecorded} of ${data.contacts.length} contacts have no recorded reason for being emailed. Find them in Contacts with the "No permission recorded" filter.`}
        </p>
      </Card>

      <PublicPostsCard />
      <RetentionCard />

      {erasing ? <ErasePersonDialog name={erasing} email={erasing} onClose={() => setErasing(null)} /> : null}
    </div>
  );
}
