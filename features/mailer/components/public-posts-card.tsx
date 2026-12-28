"use client";

import { useState } from "react";

import { contactDisplayName } from "@/lib/mailer/email";
import { agreedToPublicPosts } from "@/lib/mailer/privacy";
import { useMailer } from "@/features/mailer/mailer-provider";
import { Card, EmptyState, ErrorText, SearchInput, secondaryButton } from "@/features/mailer/components/ui";

const PAGE_SIZE = 25;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Who agreed to be named on LinkedIn / Instagram. Only people a post could be about: those with a birthday or joining date. */
export function PublicPostsCard() {
  const { data, run } = useMailer();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const people = data.contacts.filter((c) => c.dateOfBirth || c.joiningDate).sort((a, b) => contactDisplayName(a).localeCompare(contactDisplayName(b)));
  const q = query.trim().toLowerCase();
  const shown = people.filter((c) => !q || contactDisplayName(c).toLowerCase().includes(q) || c.email.includes(q));
  const agreed = people.filter(agreedToPublicPosts).length;
  const missing = shown.filter((c) => !agreedToPublicPosts(c));

  async function save(ids: string[], value: boolean) {
    setBusy(true);
    const result = await run((repo) => repo.setPublicPosts(ids, value));
    setBusy(false);
    setError(result.ok ? null : result.error);
  }

  return (
    <Card>
      <h2 className="font-display text-xl text-navy-950">
        Public posts{" "}
        <span className="font-sans text-sm text-navy-700/55">
          ({agreed} of {people.length} agreed)
        </span>
      </h2>
      <p className="mt-1 text-sm text-navy-700/70">
        Tick people only after they agree to be named on your LinkedIn and Instagram. Everyone else is left out of birthday and work anniversary posts. Posts that are already public aren&rsquo;t removed when you untick someone.
      </p>
      {people.length === 0 ? (
        <EmptyState title="Nobody has a birthday or joining date yet" />
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Search people..." className="min-w-[200px] max-w-md flex-1" />
            <button
              type="button"
              disabled={busy || missing.length === 0}
              className={secondaryButton}
              onClick={() => {
                if (window.confirm(`Record that ${missing.length} ${missing.length === 1 ? "person has" : "people have"} agreed to be named in public posts?`)) void save(missing.map((c) => c.id), true);
              }}
            >
              Tick all {q ? "found " : ""}({missing.length})
            </button>
          </div>
          <div className="mt-2">
            <ErrorText>{error}</ErrorText>
          </div>
          <ul className="mt-3 divide-y divide-navy-950/5 rounded-xl border border-navy-950/[0.07]">
            {shown.slice(0, limit).map((c) => (
              <li key={c.id}>
                <label className="flex flex-wrap items-center gap-x-3 px-3 py-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-[var(--color-gold-500)]" checked={agreedToPublicPosts(c)} disabled={busy} onChange={(e) => void save([c.id], e.target.checked)} />
                  <span className="text-navy-950">{contactDisplayName(c)}</span>
                  <span className="ml-auto text-navy-700/60">{c.publicPostsAgreedAt ? `recorded ${day(c.publicPostsAgreedAt)}` : "not recorded"}</span>
                </label>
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
  );
}
