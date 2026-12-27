import { redirect } from "next/navigation";

import { ConsultationsManager } from "@/features/admin/consultations/consultations-manager";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getConsultationSettings, listConsultations } from "@/services/consultations";

export const dynamic = "force-dynamic";
export const metadata = { title: "Consultations — EveryMoment Admin" };

/** Owner only (not in CLIENT_ALLOWED_PATHS): calls people have paid for, and when new ones can be booked. */
export default async function ConsultationsPage() {
  const admin = await getCurrentAdmin();
  if (admin?.role !== "owner") redirect("/admin");
  const [bookings, settings] = await Promise.all([listConsultations(), getConsultationSettings()]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl text-navy-950">Consultations</h1>
        <p className="mt-1 text-sm text-navy-700">Calls booked and paid for at /consultation.</p>
      </div>
      <ConsultationsManager bookings={bookings} settings={settings} />
    </div>
  );
}
