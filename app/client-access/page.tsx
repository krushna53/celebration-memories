import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ClientOtpForm } from "@/features/client-access/auth-form";
import { resetClientInvitation } from "@/features/client-access/auth-actions";
import { inviteCookie } from "@/features/client-access/server";

export const metadata: Metadata = {
  title: "Client Event Access",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ClientAccessPage({ searchParams }: { searchParams: Promise<{ invalid?: string }> }) {
  const hasInvite = (await cookies()).has(inviteCookie);
  const { invalid } = await searchParams;
  return (
    <main className="mx-auto max-w-md px-5 py-16 text-navy-950">
      <h1 className="mb-3 font-display text-4xl">Client Event Access</h1>
      <p className="mb-6 text-sm">{hasInvite
        ? "Enter the email address your invitation was sent to."
        : "Sign in with the email address linked to your events."}</p>
      {invalid && <p role="alert" className="mb-4 text-red-800">This invitation link is invalid.</p>}
      <ClientOtpForm />
      <form action={resetClientInvitation} className="mt-5">
        <button className="text-sm underline">{hasInvite ? "Sign in without this invitation" : "Start over"}</button>
      </form>
    </main>
  );
}
