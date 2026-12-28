import { redirect } from "next/navigation";
import Link from "next/link";
import { getClientUser } from "@/features/client-access/server";
import { claimGuidedWedding, GARDEN_TEMPLATE, guidedGardenCookie, latestGuidedWedding } from "@/features/weddings/guided-store";
import { weddingDesignsHref } from "@/features/weddings/preview-catalog";
import { WEDDING_ACCOUNT_PATH } from "@/lib/auth-redirect";

/** After the editor's Pay (or, with ?then=edit, its "Save draft"): sign in at /login, then the saved invitation. ?for=website: the Sacred Garden website maker's draft. /login and the wedding header's "My wedding" open it too, with neither. */
export default async function ResumeWedding({ searchParams }: { searchParams: Promise<{ then?: string; for?: string; auth_error?: string }> }) {
  const search = await searchParams;
  const thenEdit = search.then === "edit", website = search.for === "website";
  const id = website
    ? (await claimGuidedWedding(guidedGardenCookie)) ?? (await latestGuidedWedding(GARDEN_TEMPLATE))
    : (await claimGuidedWedding()) ?? (await claimGuidedWedding(guidedGardenCookie)) ?? (await latestGuidedWedding());
  const query = new URLSearchParams({ ...(website ? { for: "website" } : {}), ...(thenEdit ? { then: "edit" } : {}) }).toString();
  if (id) redirect(thenEdit ? `/account/weddings/${id}/edit` : `/account/weddings/${id}`);
  const user = await getClientUser();
  if (user) return <main className="mx-auto max-w-xl space-y-4 px-5 py-12">
    <h1 className="font-display text-3xl">No saved wedding yet</h1>
    <p>You are signed in as {user.email}, but this account has no wedding invitation or website.</p>
    <p className="flex flex-wrap gap-x-6 gap-y-3 underline"><Link href={weddingDesignsHref}>See wedding designs</Link><Link href="/login">Go to my account</Link></p>
  </main>;
  const next = `${WEDDING_ACCOUNT_PATH}${query ? `?${query}` : ""}`;
  redirect(`/login?${new URLSearchParams({ next, ...(search.auth_error ? { auth_error: "1" } : {}) })}`);
}
