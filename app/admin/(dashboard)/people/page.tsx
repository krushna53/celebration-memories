import Link from "next/link";
import { redirect } from "next/navigation";

import { StatCard } from "@/features/admin/components/stat-card";
import { PeopleTable } from "@/features/admin/people/people-table";
import { DAY_MS, istDay, istDayTime } from "@/lib/login-times";
import { getCurrentAdmin } from "@/services/admin-auth";
import { listPeople, type Person } from "@/services/people";

export const dynamic = "force-dynamic";
export const metadata = { title: "People — EveryMoment Admin" };

/** Owner only: every login with its roles, newest first, and switches to give or remove roles. */
export default async function PeoplePage() {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");

  let people: Person[] | null = null;
  try {
    people = await listPeople();
  } catch (error) {
    console.error("People could not be loaded", error);
  }
  const now = Date.now();
  const isNew = (person: Person) => now - Date.parse(person.createdAt) < 7 * DAY_MS;

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">People</h1>
      <p className="mt-1 text-sm text-navy-700/60">
        Everyone with a login, newest first. Edit roles to make someone a company, vendor, event admin or business admin, or to take a role away. To add an admin who has no login yet, use{" "}
        <Link href="/admin/platform-admins" className="underline">Platform Admins</Link>. Times are in IST.
      </p>
      {people ? (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="People" value={people.length} />
            <StatCard label="New this week" value={people.filter(isNew).length} />
            <StatCard label="Companies" value={people.filter((p) => p.roles.includes("company")).length} />
            <StatCard label="Vendors" value={people.filter((p) => p.roles.includes("vendor")).length} />
          </div>
          <div className="mt-8">
            <PeopleTable
              rows={people.map((p) => ({
                id: p.id, email: p.email, name: p.name, roles: p.roles, labels: p.labels, canDelete: p.hasDashboard, note: p.note,
                joined: istDay(p.createdAt), isNew: isNew(p), lastSignIn: p.lastSignInAt ? istDayTime(p.lastSignInAt) : null,
              }))}
            />
          </div>
        </>
      ) : (
        <p role="alert" className="mt-6 text-sm text-red-600">We couldn&rsquo;t load the list. Please reload the page.</p>
      )}
    </div>
  );
}
