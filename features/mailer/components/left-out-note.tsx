"use client";

import { joinNames } from "@/lib/mailer/announcements";
import { useMailerNav } from "@/features/mailer/mailer-nav";

/** Who's missing from the day's posts, and where to record that they agreed. */
export function LeftOutNote({ people }: { people: { id: string; name: string }[] }) {
  const navigate = useMailerNav();
  if (people.length === 0) return null;
  return (
    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {joinNames(people.map((p) => p.name))} {people.length === 1 ? "isn't" : "aren't"} in these posts: there&rsquo;s no record that they agreed to public posts. If they did, record it in{" "}
      <button type="button" className="font-medium underline underline-offset-2" onClick={() => navigate({ name: "privacy" })}>
        Data &amp; privacy
      </button>
      . Automatic emails aren&rsquo;t affected.
    </p>
  );
}
