"use client";

import { useActionState, useState } from "react";
import { manageClientInvitation } from "./admin-actions";

interface Invitation {
  id: string;
  email: string;
  status: "Pending" | "Accepted" | "Expired" | "Revoked";
  expires: string;
}

interface Activity {
  id: number;
  email: string;
  action: string;
  date: string;
}

export function ClientAccessAdminPanel({ eventId, invites, activity }: {
  eventId: string;
  invites: Invitation[];
  activity: Activity[];
}) {
  const [result, action, pending] = useActionState(manageClientInvitation.bind(null, eventId), {});
  const [copiedUrl, setCopiedUrl] = useState("");
  const [copyFailed, setCopyFailed] = useState(false);
  return (
    <div className="space-y-6">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Client email
          <input name="email" type="email" required maxLength={254} className="rounded border p-2" />
        </label>
        <button name="intent" value="invite" disabled={pending} className="rounded bg-navy-950 px-4 py-2 text-white">
          Invite Client to Edit
        </button>
      </form>
      {result.message && <p role="status">{result.message}</p>}
      {result.url && (
        <div className="grid gap-2 rounded-lg border p-3">
          <input aria-label="Client invitation link" className="w-full rounded border p-2" readOnly value={result.url} />
          <div className="flex flex-wrap gap-4">
            <button type="button" className="underline" onClick={async () => {
              try {
                await navigator.clipboard.writeText(result.url!);
                setCopiedUrl(result.url!);
                setCopyFailed(false);
              } catch { setCopyFailed(true); }
            }}>{copiedUrl === result.url ? "Copied" : "Copy link"}</button>
            <a className="underline" target="_blank" rel="noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(`Your EveryMoment editing invitation: ${result.url}`)}`}>
              Share on WhatsApp
            </a>
          </div>
          {copyFailed && <p role="status">Select and copy the link above.</p>}
        </div>
      )}
      <section>
        <h2 className="text-xl font-semibold">Invitations</h2>
        {invites.length === 0 && <p className="mt-2 text-sm">No invitations yet.</p>}
        <ul className="divide-y">
          {invites.map((invite) => (
            <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="break-all font-medium">{invite.email}</p>
                <p className="text-sm">{invite.status}{invite.status === "Pending" && ` · Expires ${invite.expires}`}</p>
              </div>
              <form action={action} className="flex gap-4">
                <input type="hidden" name="email" value={invite.email} />
                <input type="hidden" name="accessId" value={invite.id} />
                {(invite.status === "Pending" || invite.status === "Expired") &&
                  <button className="underline" name="intent" value="resend" disabled={pending}>Resend</button>}
                {invite.status !== "Revoked" &&
                  <button className="text-red-800 underline" name="intent" value="revoke" disabled={pending}>Revoke</button>}
              </form>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-xl font-semibold">Recent activity</h2>
        {activity.length === 0 && <p className="mt-2 text-sm">No activity yet.</p>}
        <ul className="divide-y">
          {activity.map((entry) => (
            <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span>{entry.email} · {entry.action}</span><span>{entry.date}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
