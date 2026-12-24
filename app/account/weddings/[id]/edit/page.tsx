import { notFound, redirect } from "next/navigation";
import { WeddingPreviewEditor } from "@/features/wedding-preview/editor";
import { editorView } from "@/features/wedding-preview/editor-view";
import { PreviewPencils } from "@/features/wedding-preview/preview-pencils";
import { readWeddingPreview } from "@/features/wedding-preview/model";
import { GARDEN_TEMPLATE, getGuidedWedding } from "@/features/weddings/guided-store";
import { GuidedGardenEditor } from "@/features/sacred-garden/guided-editor";
import { toEventDisplayData } from "@/lib/event-display";
import { getRsvpConfig } from "@/services/rsvp-config";
import PunjabiWedding from "@/templates/PunjabiWedding";

export const metadata = { title: "Edit your wedding invitation", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** The couple's own invitation in the same editor as the demo; the editor's preview frame renders through this route too. */
export default async function OwnWeddingEditor({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const found = await getGuidedWedding(id);
  if (!found) notFound();
  const accountHref = `/account/weddings/${found.event.id}`;
  if (!found.canEdit) redirect(accountHref);
  const { event } = found;
  if (event.templateSlug === GARDEN_TEMPLATE) {
    return <GuidedGardenEditor event={event} own={{ weddingId: event.id, live: found.published, paid: found.paid, accountHref }} editableUntil={found.editableUntil} />;
  }

  const inEditor = editorView(search);
  if (search.view === "invitation" || inEditor) {
    const { preview, draft } = readWeddingPreview(event, search);
    if (inEditor) preview.designConfig = { ...preview.designConfig, ...inEditor.design };
    if (typeof search.artwork === "string" && search.artwork.length < 300 && /^blob:https?:\/\/[a-z0-9.:-]+\/[a-f0-9-]{36}$/i.test(search.artwork)) {
      preview.designConfig = { ...preview.designConfig, localPreviewArtwork: search.artwork };
    }
    return <>
      <PunjabiWedding key={inEditor?.run} event={preview} displayData={toEventDisplayData(preview)} galleryPhotos={[]} milestones={[]} preview autoPreviewOpening={inEditor?.autoOpen} editor={inEditor?.editor} />
      {inEditor && <PreviewPencils theme={draft.fields.weddingTheme!} />}
    </>;
  }

  const { draft } = readWeddingPreview(event, {});
  const rsvp = await getRsvpConfig(event.id);
  return <WeddingPreviewEditor path={`${accountHref}/edit`} initial={draft} original={draft} own={{
    eventId: event.id, live: found.published, paid: found.paid, editableUntil: found.editableUntil, timezone: event.timezone,
    rsvpQuestions: rsvp.questions.map((question) => question.label).join("\n"), accountHref,
  }} />;
}
