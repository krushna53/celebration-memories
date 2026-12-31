import { AccountsPage } from "@/features/admin/platform-staff/accounts-page";
import { requireStaffPage } from "@/services/platform-staff";

export const dynamic = "force-dynamic";
export const metadata = { title: "Event Accounts — EveryMoment Admin" };

/** Owner and event admins only: every event host account. */
export default async function EventAccountsPage() {
  await requireStaffPage("event");
  return <AccountsPage area="event" />;
}
