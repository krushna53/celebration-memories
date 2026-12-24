import { notFound } from "next/navigation";
import { WEDDING_EDITOR_PATH } from "@/features/weddings/preview-catalog";
import { PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE } from "@/features/client-access/wedding-fields";
import { WeddingPreviewEditor } from "@/features/wedding-preview/editor";
import { editorView } from "@/features/wedding-preview/editor-view";
import { PreviewPencils } from "@/features/wedding-preview/preview-pencils";
import { readPreviewToken } from "@/features/wedding-preview/share";
import { readWeddingPreview } from "@/features/wedding-preview/model";
import { toEventDisplayData } from "@/lib/event-display";
import { getEventBySlug } from "@/services/events";
import PunjabiWedding from "@/templates/PunjabiWedding";

export const metadata = {
  title: "Wedding invitation preview editor",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export const dynamic = "force-dynamic";

// The design editor for the Punjabi demo wedding, at a short URL of its own.
export default async function PublicWeddingEditor({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const search = await searchParams;
  const slug = PUNJABI_DEMO_SLUG;
  const event = await getEventBySlug(slug);
  if (!event || event.pageStatus !== "published" || event.templateSlug !== PUNJABI_TEMPLATE) notFound();

  const path = WEDDING_EDITOR_PATH;
  const shared = typeof search.share === "string" ? readPreviewToken(slug, search.share) : null;
  if (search.share !== undefined && !shared) {
    return <main className="mx-auto max-w-lg px-5 py-16">
      <h1 className="text-2xl font-semibold">Preview link unavailable</h1>
      <p className="mt-3">Ask the sender to create a new link.</p>
    </main>;
  }
  const { preview, draft } = readWeddingPreview(event, shared ?? search);
  const inEditor = shared ? undefined : editorView(search);
  if (shared || search.view === "invitation" || inEditor) {
    if (inEditor) preview.designConfig = { ...preview.designConfig, ...inEditor.design };
    if (!shared && typeof search.artwork === "string" && search.artwork.length < 300
      && /^blob:https?:\/\/[a-z0-9.:-]+\/[a-f0-9-]{36}$/i.test(search.artwork)) {
      preview.designConfig = { ...preview.designConfig, localPreviewArtwork: search.artwork };
    }
    return <>
      <PunjabiWedding key={inEditor?.run} event={preview} displayData={toEventDisplayData(preview)} galleryPhotos={[]} milestones={[]} preview autoPreviewOpening={inEditor?.autoOpen} editor={inEditor?.editor} />
      {inEditor && <PreviewPencils theme={draft.fields.weddingTheme!} />}
    </>;
  }
  const requested = Object.fromEntries(["weddingTheme", "openingStyle", "coupleCaricature"]
    .flatMap((key) => key in search ? [[key, draft.fields[key] ?? ""]] : []));
  return <WeddingPreviewEditor path={path} initial={draft} original={readWeddingPreview(event, {}).draft} requested={requested} />;
}
