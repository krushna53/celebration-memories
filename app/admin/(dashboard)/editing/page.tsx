import { redirect } from "next/navigation";

import { EditingList } from "@/features/admin/editing/editing-list";
import { sealUsage } from "@/features/sacred-garden/lib/envelope-video-service.mjs";
import { envelopeStores } from "@/features/sacred-garden/lib/stores.mjs";
import { editUnlockPriceLabel } from "@/lib/wedding-publication";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getEditWindowSettings, listEditWindowEvents } from "@/services/event-edit-window";

export const dynamic = "force-dynamic";

export default async function AdminEditingPage() {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");
  const [events, settings] = await Promise.all([listEditWindowEvents(), getEditWindowSettings()]);
  const websites = events.filter((event) => event.website && event.paidWedding);
  const { store } = websites.length ? await envelopeStores() : { store: null };
  const seals = Object.fromEntries(await Promise.all(websites.map(async ({ id }) => [id, await sealUsage(store, id).catch(() => null)] as const)));

  return (
    <div>
      <h1 className="font-display text-2xl text-navy-950">Editing Windows</h1>
      <p className="mt-1 max-w-3xl text-sm text-navy-700/60">
        Customers who publish an event (through /start or a wedding design) can change its page for free for a few days.
        After that, page content is frozen until they pay {editUnlockPriceLabel}, or you give them more time here.
        Guests, RSVPs, invites and memories are never frozen. Events live before this existed have unlimited editing.
      </p>
      <div className="mt-6"><EditingList events={events} settings={settings} seals={seals} unlockPrice={editUnlockPriceLabel} /></div>
    </div>
  );
}
