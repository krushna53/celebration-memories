import { redirect } from "next/navigation";
import { AccountSignIn } from "@/features/account/account-sign-in";
import { claimGuidedWedding, latestGuidedWedding } from "@/features/weddings/guided-store";

/** After the editor's Pay (or, with ?then=edit, its "Save draft"): sign in, then the saved invitation. */
export default async function ResumeWedding({ searchParams }: { searchParams: Promise<{ then?: string }> }) {
  const thenEdit = (await searchParams).then === "edit";
  const id = (await claimGuidedWedding()) ?? (await latestGuidedWedding());
  if (id) redirect(thenEdit ? `/account/weddings/${id}/edit` : `/account/weddings/${id}`);
  return <main className="mx-auto max-w-xl space-y-4 px-5 py-12">
    <h1 className="font-display text-3xl">Continue with your saved invitation</h1>
    {thenEdit
      ? <AccountSignIn next="/account/weddings/resume?then=edit"
        intro="Your draft is saved. Sign in or create your account to keep it and carry on editing."
        sentMessage="Check your email for a sign-in link. It opens your invitation with everything you filled in." />
      : <AccountSignIn next="/account/weddings/resume" intro="Your edits are saved. Sign in to pay, choose your web address and publish." />}
  </main>;
}
