import { NextResponse } from "next/server";

import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { appOrigin } from "@/services/mailer/live-call";
import { remindEndingPlans } from "@/services/mailer/plan-orders";
import { runAutomationsForAllTenants } from "@/services/mailer/live-mailer";
import { mailerTenantAllowed } from "@/services/mailer/access";
import { retryPaymentAlerts } from "@/services/payment-alerts";

/**
 * Event Mailer automations — birthday greetings, HR birthday reminders and
 * work-anniversary emails (lib/mailer/automations.ts), for every account
 * that may use the Mailer (lib/mailer/access.ts) and has one switched on.
 *
 * Call it on a schedule (hourly is fine — e.g. a Netlify Scheduled
 * Function, pg_cron + pg_net, or any external cron service):
 *   POST /api/cron/mailer-automations
 *   Authorization: Bearer <CRON_SECRET>
 * Personal emails go from 09:00 India time and team announcements from each
 * company's "Send at" time; an email that was already sent is never sent
 * again, so extra calls are harmless.
 *
 * It also reminds companies whose paid plan is about to end, and resends the
 * owner's payment alerts that failed (services/payment-alerts.ts).
 *
 * Protected by CRON_SECRET like /api/cron/admin-notifications.
 */
async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ success: false, error: "CRON_SECRET not configured" }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  await retryPaymentAlerts().catch((err: unknown) => console.error("payment alert retry failed:", err instanceof Error ? err.message : err));
  if (configuredBackendName() !== "firestore") {
    return NextResponse.json({ success: true, ran: false, reason: "Mailer live data needs MAILER_EMAIL_CONFIG_STORE=firestore" });
  }

  try {
    const result = await runAutomationsForAllTenants(await appOrigin(), Date.now(), mailerTenantAllowed);
    // Quiet hours are the same as for the automatic emails.
    const reminded = result.ran ? await remindEndingPlans(Date.now(), mailerTenantAllowed) : 0;
    return NextResponse.json({ success: true, ...result, reminded });
  } catch (err) {
    console.error("mailer-automations cron failed:", { name: (err as Error)?.name });
    return NextResponse.json({ success: false, error: "Job failed" }, { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;
export const dynamic = "force-dynamic";
