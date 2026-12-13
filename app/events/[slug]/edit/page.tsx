import Link from "next/link";
import { notFound } from "next/navigation";

import { PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE, ceremonies, isWeddingCaricature, isWeddingOpeningStyle, resolveWeddingOpeningStyle, sealMonogramLimit, weddingCaricatureOptions } from "@/features/client-access/wedding-fields";
import { ceremonyFields } from "@/features/client-access/editor-fields";
import { toEventDisplayData } from "@/lib/event-display";
import { buildMapsSearchUrl } from "@/lib/maps";
import { utcIsoToZonedInputValue, zonedInputValueToUtcIso } from "@/lib/timezone";
import { getEventBySlug } from "@/services/events";
import PunjabiWedding from "@/templates/PunjabiWedding";

export const metadata = {
  title: "Wedding invitation preview editor",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

const details = [
  ["venueName", "Venue name"], ["venueAddress", "Venue address"],
  ["wishMessage", "Welcome message"], ["dressCode", "Dress code"],
] as const;
const invitation = [
  ["bride", "Bride’s name"], ["groom", "Groom’s name"],
  ["brideParents", "Bride’s parents"], ["groomParents", "Groom’s parents"],
  ["heroIntro", "Invitation line"], ["hashtag", "Wedding hashtag"],
  ["gift", "Gift preferences"], ["closing", "Closing message"],
] as const;

const inputStyle = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900";

export default async function PublicWeddingEditor({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  if (slug !== PUNJABI_DEMO_SLUG) notFound();
  const event = await getEventBySlug(slug);
  if (!event || event.pageStatus !== "published" || event.templateSlug !== PUNJABI_TEMPLATE) notFound();

  const path = `/events/${slug}/edit`;
  const query = new URLSearchParams();
  const design = { ...event.designConfig };
  const preview = { ...event };
  const get = (key: string, limit = 240) => {
    const value = search[key];
    if (typeof value !== "string" || value.length > limit) return undefined;
    const trimmed = value.trim();
    query.set(key, trimmed);
    return trimmed;
  };

  for (const [key] of details) preview[key] = get(key) ?? event[key];
  for (const [key] of invitation) design[key] = get(key) ?? design[key] ?? "";
  for (const [key] of ceremonies) {
    for (const [suffix] of ceremonyFields) {
      const field = `${key}${suffix}`;
      design[field] = get(field) ?? design[field] ?? "";
    }
  }
  const style = get("openingStyle");
  if (isWeddingOpeningStyle(style, true)) design.openingStyle = style;
  const art = get("coupleCaricature");
  if (isWeddingCaricature(art)) design.coupleCaricature = art;
  design.sealMonogram = get("sealMonogram", sealMonogramLimit) ?? design.sealMonogram ?? "";
  const dateTime = get("startAt", 16);
  if (dateTime && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(dateTime)) {
    const iso = zonedInputValueToUtcIso(dateTime, event.timezone);
    if (utcIsoToZonedInputValue(iso, event.timezone) === dateTime) preview.startAt = iso;
  }
  if (preview.venueAddress !== event.venueAddress) {
    preview.mapsUrl = preview.venueAddress ? buildMapsSearchUrl(preview.venueAddress) : null;
    preview.mapsEmbedUrl = null;
  }
  preview.designConfig = design;
  if (search.view === "invitation") {
    return <PunjabiWedding event={preview} displayData={toEventDisplayData(preview)} galleryPhotos={[]} milestones={[]} preview />;
  }

  query.set("view", "invitation");
  const previewUrl = `${path}?${query.toString()}`;
  const field = (key: string, label: string, value: string | null | undefined, limit = 240) => (
    <label key={key} className="grid gap-1 text-sm font-medium text-stone-800">
      {label}
      <input name={key} defaultValue={value ?? ""} maxLength={limit} className={inputStyle} />
    </label>
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 text-stone-900">
      <h1 className="font-display text-3xl">Wedding invitation preview editor</h1>
      <p className="mt-2 text-sm text-stone-600">Edit the fields and select Update preview. Preview settings are included in the link. The live invitation keeps its published settings.</p>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form action={path} className="grid gap-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
          {invitation.map(([key, label]) => field(key, label, design[key]))}
          {details.map(([key, label]) => field(key, label, preview[key]))}
          <label className="grid gap-1 text-sm font-medium">
            Wedding date and time
            <input type="datetime-local" name="startAt" className={inputStyle}
              defaultValue={utcIsoToZonedInputValue(preview.startAt, event.timezone)} required />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Invitation opening
            <select name="openingStyle" className={inputStyle} defaultValue={resolveWeddingOpeningStyle(design.openingStyle, true)}>
              <option value="curtain">Silk curtain and envelope film</option>
              <option value="envelope">Wax-sealed envelope</option>
              <option value="none">Go straight to the invitation</option>
            </select>
          </label>
          {field("sealMonogram", "Wax seal initials", design.sealMonogram, sealMonogramLimit)}
          <label className="grid gap-1 text-sm font-medium">
            Couple artwork
            <select name="coupleCaricature" className={inputStyle} defaultValue={isWeddingCaricature(design.coupleCaricature) ? design.coupleCaricature : "with-turban"}>
              {weddingCaricatureOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <details className="rounded-lg border border-stone-200 p-3">
            <summary className="cursor-pointer font-medium">Ceremony schedule</summary>
            {ceremonies.map(([key, label]) => (
              <fieldset key={key} className="mt-4 grid gap-2">
                <legend className="font-medium">{label}</legend>
                {ceremonyFields.map(([suffix, label]) => field(`${key}${suffix}`, label, design[`${key}${suffix}`]))}
              </fieldset>
            ))}
          </details>
          <div className="flex flex-wrap items-center gap-3">
            <button className="rounded-lg bg-stone-900 px-4 py-2 text-sm text-white">Update preview</button>
            <Link href={path} className="text-sm underline">Reset to published settings</Link>
          </div>
        </form>
        <section className="lg:sticky lg:top-4">
          <div className="mb-3 flex flex-wrap justify-between gap-2">
            <h2 className="font-semibold">Invitation preview</h2>
            <Link href={previewUrl} target="_blank" rel="noreferrer" className="text-sm underline">Open shareable preview</Link>
          </div>
          <iframe className="h-[75vh] w-full rounded-lg border border-stone-300" src={previewUrl} title="Wedding invitation preview" />
        </section>
      </div>
    </main>
  );
}
