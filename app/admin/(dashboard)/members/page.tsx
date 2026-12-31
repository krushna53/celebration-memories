import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/services/admin-auth";
import { listAdmins } from "@/services/admin-users";
import { listAllActiveEvents } from "@/services/events";
import { loadAccountDirectory } from "@/services/platform-staff";
import { MemberList } from "@/features/admin/members/member-list";

export const dynamic = "force-dynamic";

/**
 * Owner-only directory of everyone who can sign in to the admin
 * dashboard at all — every row in the `admins` table. Not to be
 * confused with Invitees (event guests, no login, see /admin/invitees).
 */
export default async function AdminMembersPage({ searchParams }: { searchParams: Promise<{ event?: string; add?: string }> }) {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");

  const [admins, events, query, directory] = await Promise.all([listAdmins(), listAllActiveEvents(), searchParams, loadAccountDirectory()]);
  const members = admins.map((member) => ({
    ...member,
    eventLabel: directory.eventsFor(member.id).join(", ") || member.eventLabel,
    types: directory.typesFor(member.id, member.role),
  }));
  const eventOptions = events.map((event) => ({ id: event.id, label: event.honoreeName }));
  // "Add user" on Editing Windows opens the add form with that wedding already chosen.
  const initialEventId = eventOptions.some((event) => event.id === query.event) ? query.event : undefined;

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">Members</h1>
      <p className="mt-1 text-sm text-navy-700/60">
        Everyone with a dashboard login — you (the owner), event hosts, business accounts and any admins you appointed.
        This is separate from Invitees, which is your event guest list and
        has no login at all.
      </p>
      <div className="mt-6">
        <MemberList initialMembers={members} events={eventOptions} initialEventId={initialEventId} initiallyAdding={query.add === "1"} />
      </div>
    </div>
  );
}
