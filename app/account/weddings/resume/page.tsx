import { redirect } from "next/navigation";
import { AccountSignIn } from "@/features/account/account-sign-in";
import { claimGuidedWedding, latestGuidedWedding } from "@/features/weddings/guided-store";

export default async function ResumeWedding() {
  const id = (await claimGuidedWedding()) ?? (await latestGuidedWedding());
  if (id) redirect(`/account/weddings/${id}`);
  return <main className="mx-auto max-w-xl space-y-4 px-5 py-12">
    <h1 className="font-display text-3xl">Continue with your saved invitation</h1>
    <AccountSignIn next="/account/weddings/resume" intro="Your edits are saved. Sign in to pay, choose your web address and publish." />
  </main>;
}
