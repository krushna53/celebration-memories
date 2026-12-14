import { redirect } from "next/navigation";

import { EditingList } from "@/features/admin/editing/editing-list";
import { editUnlockPriceLabel } from "@/lib/wedding-publication";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getEditWindowSettings, listEditWindowEvents } from "@/services/event-edit-window";

export const dynamic = "force-dynamic";

export default async function AdminEditingPage() {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");
  const [events, settings] = await Promise.all([listEditWindowEvents(), getEditWindowSettings()]);

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">Editing Windows</h1>
      <p className="mt-1 max-w-3xl text-sm text-navy-700/60">
        Customers who publish an event (through /start or a wedding design) can change its page for free for a few days.
        After that, page content is frozen until they pay {editUnlockPriceLabel}, or you give them more time here.
        Guests, RSVPs, invites and memories are never frozen. Events live before this existed have unlimited editing.
      </p>
      <div className="mt-6"><EditingList events={events} settings={settings} unlockPrice={editUnlockPriceLabel} /></div>
    </div>
  );
}
