import { notFound, redirect } from "next/navigation";
import { getCurrentAdmin, requireAdminForEvent } from "@/services/admin-auth";
import { getEventById } from "@/services/events";
import { PUNJABI_TEMPLATE } from "@/features/client-access/wedding-fields";
import { toEventDisplayData } from "@/lib/event-display";
import { isWeddingTheme } from "@/lib/wedding-themes";
import PunjabiWedding from "@/templates/PunjabiWedding";

export const metadata = { title: "Wedding design preview", robots: { index: false, follow: false } };

export default async function WeddingDesignPreview({ searchParams }: {
  searchParams: Promise<{ event?: string; theme?: string }>;
}) {
  const { event: eventId, theme } = await searchParams;
  if (!await getCurrentAdmin()) redirect("/admin/login");
  if (!eventId || !/^[a-f0-9-]{36}$/i.test(eventId)) notFound();
  try {
    await requireAdminForEvent(eventId);
  } catch {
    notFound();
  }
  const event = await getEventById(eventId);
  if (!event || event.templateSlug !== PUNJABI_TEMPLATE) notFound();
  const preview = {
    ...event,
    designConfig: { ...event.designConfig, weddingTheme: isWeddingTheme(theme) ? theme : "", openingStyle: "none" },
  };
  return <PunjabiWedding event={preview} displayData={toEventDisplayData(preview)} galleryPhotos={[]} milestones={[]} preview />;
}
