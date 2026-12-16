import Link from "next/link";
import { requireClientEvent } from "@/features/client-access/server";
import { ceremonies, PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE, weddingOpeningFields, weddingOptions, weddingTextFields } from "@/features/client-access/wedding-fields";
import { ceremonyFields, eventFields, type ClientEditableEvent } from "@/features/client-access/editor-fields";
import { ClientEventEditor } from "@/features/client-access/editor";

export default async function EditClientEventPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { event } = await requireClientEvent(eventId);
  const designFields = [
    ...weddingOpeningFields,
    ...weddingTextFields.map(({ key }) => key),
    ...weddingOptions.map(([key]) => key),
    ...ceremonies.flatMap(([key]) => [`${key}Visible`, ...ceremonyFields.map(([suffix]) => `${key}${suffix}`)]),
  ];
  const designConfig = event.templateSlug === PUNJABI_TEMPLATE && event.designConfig
    ? Object.fromEntries(designFields.map((key) => [key, event.designConfig?.[key]]).filter(([, value]) => typeof value === "string"))
    : null;
  const editable: ClientEditableEvent = {
    ...Object.fromEntries(eventFields.map(({ key }) => [key, event[key]])) as Pick<ClientEditableEvent, typeof eventFields[number]["key"]>,
    id: event.id,
    templateSlug: event.templateSlug,
    timezone: event.timezone,
    startAt: event.startAt,
    endAt: event.endAt,
    updatedAt: event.updatedAt,
    publicRsvpEnabled: event.publicRsvpEnabled,
    publicMemoriesEnabled: event.publicMemoriesEnabled,
    designConfig: designConfig as Record<string, string> | null,
  };
  return (
    <main className="mx-auto max-w-4xl space-y-5 px-5 py-10 text-navy-950">
      <Link href="/client-dashboard" className="text-sm underline">My events</Link>
      <h1 className="font-display text-4xl">Edit {event.eventTitle || event.honoreeName}</h1>
      <p className="text-sm">Saving updates the event website. Its current publishing status is {event.pageStatus}.</p>
      <ClientEventEditor key={event.id} event={editable} curtainAvailable={event.slug === PUNJABI_DEMO_SLUG} />
    </main>
  );
}
