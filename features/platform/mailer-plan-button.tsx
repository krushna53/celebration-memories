"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import type { MailerPlanId } from "@/lib/mailer/plans";
import { rememberPendingPlan } from "@/lib/mailer/pending-plan";
import { supabaseBrowser } from "@/lib/supabase/client";

const SIGNUP_HREF = "/signup?role=business_owner";

/**
 * A plan card's button on /email-campaigns. A paid plan is remembered
 * (lib/mailer/pending-plan.ts) so the Mailer opens that plan's checkout —
 * the same dialog as "Choose …" under Plan & usage. Signed in: straight to
 * the Mailer. Not signed in: sign up as a Business Owner first. Without
 * JavaScript the plain link still leads to sign-up.
 */
export function MailerPlanButton({ planId, label, paid }: { planId: MailerPlanId; label: string; paid: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function go(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    if (paid) rememberPendingPlan(planId);
    let signedIn = false;
    try {
      // Reads the session from this browser's cookies — no request to the server.
      signedIn = Boolean((await supabaseBrowser().auth.getSession()).data.session);
    } catch {
      signedIn = false;
    }
    router.push(signedIn ? (paid ? `/admin/mailer?view=plan&buy=${planId}` : "/admin/mailer") : SIGNUP_HREF);
  }

  return (
    <Button asChild className="w-full">
      <a href={SIGNUP_HREF} onClick={go} aria-busy={busy || undefined}>
        {paid ? `Choose ${label}` : "Start free"}
      </a>
    </Button>
  );
}
