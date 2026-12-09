import type { Metadata } from "next";

import { getCurrentAdmin } from "@/services/admin-auth";
import { formatLoginCode, isPendingCode, normalizeLoginCode } from "@/services/claude-sessions";
import { getSocialConnection } from "@/services/social-connections";
import { ClaudeApprove, ClaudeSignIn } from "@/features/claude-connect/claude-connect-panels";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Log in to Claude | EveryMoment", robots: { index: false, follow: false } };

/**
 * "everymoment login" in Claude sends people here with ?code=XXXX-XXXX.
 * They sign in with EveryMoment's own login (so the password never passes
 * through Claude), then approve that code. See services/claude-sessions.ts.
 */
export default async function ClaudeConnectPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code: raw } = await searchParams;
  const code = normalizeLoginCode(raw);
  const pending = code ? await isPendingCode(code) : false;
  const admin = await getCurrentAdmin();

  let body: React.ReactNode;
  if (!code || !pending) {
    body = (
      <p className="text-center text-sm text-brand-ink/70">
        This login link has expired or was already used. In Claude, type <strong>everymoment login</strong> to get a new one.
      </p>
    );
  } else if (!admin) {
    body = <ClaudeSignIn code={formatLoginCode(code)} />;
  } else if (admin.role !== "owner" && admin.role !== "client") {
    body = <p className="text-center text-sm text-brand-ink/70">This account can&apos;t post from Claude. Sign in with an event host account.</p>;
  } else {
    const linkedIn = await getSocialConnection(admin.id, "linkedin");
    body = (
      <ClaudeApprove code={formatLoginCode(code)} account={admin.name ?? admin.email} linkedInConnected={Boolean(linkedIn && !linkedIn.expired)} />
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-navy px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl">
        <div className="mb-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/everymoment-logo-icon.svg" alt="" aria-hidden="true" className="mx-auto h-10 w-10" />
          <h1 className="mt-3 font-display text-2xl text-brand-ink">Log in to Claude</h1>
          <p className="mt-1 text-sm text-brand-ink/60">with your EveryMoment account</p>
        </div>
        {body}
      </div>
    </div>
  );
}
