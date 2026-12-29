import { redirect } from "next/navigation";

import { TemplateReels } from "@/features/admin/template-reels/template-reels";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getTemplateReelDashboard } from "@/services/template-reels";

export const dynamic = "force-dynamic";

/** Owner-only: promo reels of our own wedding designs. See docs/template-reels.md. */
export default async function AdminTemplateReelsPage() {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");
  const data = await getTemplateReelDashboard();
  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">Template Reels</h1>
      <p className="mt-1 max-w-3xl text-sm text-navy-700/60">
        Approve a wedding design and two vertical reels are made from its real page: one on a laptop, one on a phone. Nothing is posted until you approve and schedule it.
      </p>
      <div className="mt-6">
        {data ? <TemplateReels data={data} /> : <p className="text-sm text-navy-700/60">Not set up yet: its database tables haven&rsquo;t been created.</p>}
      </div>
    </div>
  );
}
