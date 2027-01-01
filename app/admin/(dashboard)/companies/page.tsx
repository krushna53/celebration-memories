import { AccountsPage } from "@/features/admin/platform-staff/accounts-page";
import { requireStaffPage } from "@/services/platform-staff";

export const dynamic = "force-dynamic";
export const metadata = { title: "Business Accounts — EveryMoment Admin" };

/** Owner and business admins only: every company account (Marketplace vendors are left out). */
export default async function BusinessAccountsPage() {
  await requireStaffPage("business");
  return <AccountsPage area="business" />;
}
