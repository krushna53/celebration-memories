import { redirect } from "next/navigation";

import { MarketingManager } from "@/features/admin/marketing/marketing-manager";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getMarketingDashboard } from "@/services/marketing";

export const dynamic = "force-dynamic";

/** Owner-only: EveryMoment's own marketing, drafted weekly by Claude and approved here. See docs/marketing-manager.md. */
export default async function AdminMarketingPage() {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");
  const data = await getMarketingDashboard();
  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">AI Marketing Manager</h1>
      <p className="mt-1 max-w-3xl text-sm text-navy-700/60">
        Every Monday Claude checks the website for what&rsquo;s new and drafts the week&rsquo;s Instagram and LinkedIn posts. Nothing is published or paid for until you approve it here.
      </p>
      <div className="mt-6">
        {data ? <MarketingManager data={data} /> : <p className="text-sm text-navy-700/60">Not set up yet: its database tables haven&rsquo;t been created.</p>}
      </div>
    </div>
  );
}
