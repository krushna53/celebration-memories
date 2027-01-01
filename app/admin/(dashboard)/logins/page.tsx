import Link from "next/link";
import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/services/admin-auth";
import { listLoginActivity, type LoginActivityRow } from "@/services/login-activity";
import { loadAccountDirectory, type AccountDirectory } from "@/services/platform-staff";
import { DAY_MS, istDay, istDayTime, signedInWithin, timeAgo } from "@/lib/login-times";
import { StatCard } from "@/features/admin/components/stat-card";
import { LoginActivityTable, type LoginActivityDisplayRow } from "@/features/admin/logins/login-activity-table";

export const dynamic = "force-dynamic";

function toDisplayRow(row: LoginActivityRow, directory: AccountDirectory, now: number): LoginActivityDisplayRow {
  const badges = directory.typesFor(row.id, row.adminRole);
  if (row.kinds.includes("forms")) badges.push("Forms");
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    badges,
    lastSignIn: row.lastSignInAt ? istDayTime(row.lastSignInAt) : null,
    lastSignInRelative: row.lastSignInAt ? timeAgo(row.lastSignInAt, now) : null,
    recent: row.lastSignInAt ? now - new Date(row.lastSignInAt).getTime() < 7 * DAY_MS : false,
    joined: istDay(row.createdAt),
  };
}

/**
 * Owner-only: when did each login last sign in? Covers every Supabase
 * Auth account on the platform — event hosts, business accounts and
 * Build RSVP / Form owners — straight from auth.users.last_sign_in_at
 * (see services/login-activity.ts).
 */
export default async function AdminLoginsPage() {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");

  let rows: LoginActivityRow[];
  let directory: AccountDirectory;
  try {
    [rows, directory] = await Promise.all([listLoginActivity(), loadAccountDirectory()]);
  } catch (error) {
    console.error("Login activity could not be loaded", error);
    return (
      <div>
        <h1 className="font-display text-2xl text-navy-950">Login Activity</h1>
        <p className="mt-4">We couldn’t load the latest sign-in times. Please try again.</p>
        <Link href="/admin/logins" className="mt-4 inline-block underline">Reload login activity</Link>
      </div>
    );
  }
  const now = Date.now();

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">Login Activity</h1>
      <p className="mt-1 text-sm text-navy-700/60">
        When each account last signed in: event hosts, business accounts, form owners and admins. Staying signed in on a
        device doesn&rsquo;t count as a new login, so this shows the last time someone actually entered their
        password or used a sign-in link. Times are in IST.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total accounts" value={rows.length} />
        <StatCard label="Last 24 hours" value={signedInWithin(rows, 1, now)} />
        <StatCard label="Last 7 days" value={signedInWithin(rows, 7, now)} />
        <StatCard label="Never signed in" value={rows.filter((r) => !r.lastSignInAt).length} />
      </div>

      <div className="mt-8">
        <LoginActivityTable rows={rows.map((row) => toDisplayRow(row, directory, now))} />
      </div>
    </div>
  );
}
