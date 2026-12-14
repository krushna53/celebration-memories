import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getWeddingPublicationOrder, reconcileWeddingPublication } from "@/services/wedding-publication-orders";

export const dynamic = "force-dynamic";

/** Cashfree's return page for a host's editing unlock (features/admin/edit-window/actions.ts). */
export default async function EditUnlockReturnPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  const { order: orderId } = await searchParams;
  const order = orderId ? await getWeddingPublicationOrder(orderId, admin.id).catch(() => null) : null;
  const status = order?.kind === "edit" ? await reconcileWeddingPublication(order.id, admin.id).catch(() => "pending") : null;

  return (
    <div className="max-w-xl rounded-xl border border-navy-950/10 bg-white p-6">
      <h1 className="font-display text-2xl text-navy-950">
        {status === "paid" ? "Editing is open again" : status === "pending" ? "Payment confirmation is pending" : "Editing unlock"}
      </h1>
      <p className="mt-2 text-sm text-navy-700/70">
        {status === "paid" ? "Thank you for your payment. The banner above shows how long you can make changes."
          : status === "pending" ? "Refresh this page in a moment."
          : status === "review" ? "Your payment was received but needs a manual check. Contact EveryMoment."
          : "We couldn't find that payment."}
      </p>
      <Link href="/admin/event-settings" className="mt-4 inline-block text-sm font-semibold text-navy-950 underline">Go to Event Settings</Link>
    </div>
  );
}
