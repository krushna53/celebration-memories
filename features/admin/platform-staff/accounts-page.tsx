import { StatCard } from "@/features/admin/components/stat-card";
import { AccountsTable } from "@/features/admin/platform-staff/accounts-table";
import { istDay, istDayTime, signedInWithin, timeAgo } from "@/lib/login-times";
import type { StaffArea } from "@/lib/platform-staff";
import { companyNamesFor } from "@/services/company-names";
import { listPlatformAccounts, type PlatformAccount } from "@/services/platform-staff";

const COPY: Record<StaffArea, { title: string; intro: string; total: string; labelsHeading: string | null; kindLabels: Record<string, string> }> = {
  business: {
    title: "Business Accounts",
    intro: "Every company that signed up as Business Owner to use the Event Mailer. Marketplace vendors aren't listed here.",
    total: "Business accounts",
    labelsHeading: null,
    kindLabels: {},
  },
  event: {
    title: "Event Accounts",
    intro: "Everyone who hosts an event, or signed up as Event Owner and hasn't created one yet.",
    total: "Event accounts",
    labelsHeading: "Events",
    kindLabels: { host: "Has event", no_event: "No event yet" },
  },
};

/** The page body shared by /admin/companies and /admin/event-accounts. The page itself checks access first. */
export async function AccountsPage({ area }: { area: StaffArea }) {
  const copy = COPY[area];
  let accounts: PlatformAccount[] | null = null;
  try {
    accounts = await listPlatformAccounts(area);
    // The database also returns Marketplace vendors; this page is for companies. Someone who is both stays.
    if (area === "business") accounts = accounts.filter((a) => a.kinds.includes("company"));
  } catch (error) {
    console.error("Platform accounts could not be loaded", error);
  }
  const companies = await companyNamesFor((accounts ?? []).map((a) => a.id));
  const now = Date.now();

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">{copy.title}</h1>
      <p className="mt-1 text-sm text-navy-700/60">{copy.intro} Times are in IST.</p>
      {accounts ? (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label={copy.total} value={accounts.length} />
            <StatCard label="Signed in, last 24 hours" value={signedInWithin(accounts, 1, now)} />
            <StatCard label="Signed in, last 7 days" value={signedInWithin(accounts, 7, now)} />
            <StatCard label="Never signed in" value={accounts.filter((a) => !a.lastSignInAt).length} />
          </div>
          {companies.complete ? null : <p role="alert" className="mt-6 text-sm text-red-600">Some company names couldn&rsquo;t be loaded. Reload the page to try again.</p>}
          <div className="mt-8">
            <AccountsTable
              kindLabels={copy.kindLabels}
              labelsHeading={copy.labelsHeading}
              showCompany={area === "business" || companies.names.size > 0}
              rows={accounts.map((a) => ({
                id: a.id,
                email: a.email,
                name: a.name,
                companyName: companies.names.get(a.id) ?? null,
                kinds: a.kinds,
                labels: a.labels,
                lastSignIn: a.lastSignInAt ? istDayTime(a.lastSignInAt) : null,
                lastSignInRelative: a.lastSignInAt ? timeAgo(a.lastSignInAt, now) : null,
                joined: istDay(a.createdAt),
              }))}
            />
          </div>
        </>
      ) : (
        <p role="alert" className="mt-6 text-sm text-red-600">We couldn&rsquo;t load the accounts. Please reload the page.</p>
      )}
    </div>
  );
}
