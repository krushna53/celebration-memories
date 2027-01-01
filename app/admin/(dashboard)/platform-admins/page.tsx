import { redirect } from "next/navigation";

import { StaffManager } from "@/features/admin/platform-staff/staff-manager";
import { getCurrentAdmin } from "@/services/admin-auth";
import { listPlatformStaff } from "@/services/platform-staff";

export const dynamic = "force-dynamic";
export const metadata = { title: "Platform Admins — EveryMoment Admin" };

/** Owner only: who is an event admin and who is a business admin. */
export default async function PlatformAdminsPage() {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");
  const staff = await listPlatformStaff();

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">Platform Admins</h1>
      <p className="mt-1 text-sm text-navy-700/60">
        Add as many event admins and business admins as you need. Each one sees only the account list for their role, and
        can&rsquo;t open anyone&rsquo;s event, emails or photos. Only you can add or remove them.
      </p>
      <div className="mt-6">
        <StaffManager staff={staff} />
      </div>
    </div>
  );
}
