import { resolveAdminEvent } from "@/lib/admin-event";
import { editUnlockPriceLabel } from "@/lib/wedding-publication";
import { startEventEditCheckout } from "@/features/admin/edit-window/actions";
import { EditCountdown } from "@/features/weddings/edit-countdown";
import { WeddingCheckoutForm } from "@/features/weddings/checkout-form";
import type { CurrentAdmin } from "@/services/admin-auth";
import { getEditWindowSettings, getEventEditWindow } from "@/services/event-edit-window";

/**
 * Strip across the host's admin while their event has an editing window (services/event-edit-window.ts):
 * a countdown while page changes are free, then the ₹ unlock once they are frozen. Nothing for unlimited events.
 */
export async function EditWindowBanner({ admin }: { admin: CurrentAdmin }) {
  if (admin.role !== "client") return null;
  const event = await resolveAdminEvent(admin).catch(() => null);
  if (!event) return null;
  const state = await getEventEditWindow(event.id).catch(() => null);
  if (!state || state.kind === "unlimited" || !state.until) return null;

  return (
    <div className="border-b border-gold-500/20 bg-ivory-50">
      <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
        <EditCountdown until={state.until} timezone={event.timezone} />
        {!state.open && <details className="mt-2 text-sm text-navy-900">
          <summary className="cursor-pointer font-semibold">
            Page details, design, timeline and gallery are frozen. Unlock {(await getEditWindowSettings()).unlockDays} more days for {editUnlockPriceLabel}
          </summary>
          <p className="mt-1 text-navy-700/70">Guests, RSVPs, invites and memories keep working either way.</p>
          <div className="max-w-sm">
            <WeddingCheckoutForm priceLabel={editUnlockPriceLabel} start={startEventEditCheckout.bind(null, event.id)} />
          </div>
        </details>}
      </div>
    </div>
  );
}
