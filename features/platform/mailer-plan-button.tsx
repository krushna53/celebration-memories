"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { myMailerPlanAction } from "@/features/platform/mailer-plan-actions";
import { planButtonLabel, type MailerPlanId } from "@/lib/mailer/plans";
import { rememberPendingPlan } from "@/lib/mailer/pending-plan";
import { supabaseBrowser } from "@/lib/supabase/client";

const SIGNUP_HREF = "/signup?role=business_owner";

/** Several buttons ask at once: one request answers them all. Not kept, so a later sign-in is noticed. */
let asking: Promise<MailerPlanId | null> | null = null;
function currentPlanId(): Promise<MailerPlanId | null> {
  asking ??= (async () => {
    try {
      // Visitors are told apart in the browser, without a request to the server.
      if (!(await supabaseBrowser().auth.getSession()).data.session) return null;
      return await myMailerPlanAction();
    } catch {
      return null;
    }
  })().finally(() => {
    asking = null;
  });
  return asking;
}

/**
 * A plan card's button on /email-campaigns and /pricing. Signed in, it says
 * "Upgrade to …" (from the account's current plan) instead of "Choose …". A paid plan is remembered
 * (lib/mailer/pending-plan.ts) so the Mailer opens that plan's
 * checkout, like the buttons under Plan & usage. Signed in: straight to
 * the Mailer. Not signed in: sign up as a Business Owner first. Without
 * JavaScript the plain link still leads to sign-up.
 */
export function MailerPlanButton({ planId, paid }: { planId: MailerPlanId; paid: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<MailerPlanId | null>(null);

  useEffect(() => {
    if (!paid) return;
    let mounted = true;
    void currentPlanId().then((id) => mounted && setCurrent(id));
    return () => {
      mounted = false;
    };
  }, [paid]);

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
        {planButtonLabel(planId, current)}
      </a>
    </Button>
  );
}
