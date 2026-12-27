import { NextResponse } from "next/server";

import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { handleDeliveryEvent, verifyWebhook } from "@/services/mailer/delivery-events";

/**
 * Resend → Webhooks for the SHARED Mailer account (docs/mailer-plans.md):
 * email.bounced, email.complained and email.suppressed. A 5xx makes Resend
 * send the report again later.
 */
export async function POST(req: Request) {
  const secret = process.env.MAILER_SHARED_RESEND_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret || configuredBackendName() !== "firestore") return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const body = await req.text();
  const h = req.headers;
  if (!verifyWebhook(secret, { id: h.get("svix-id"), timestamp: h.get("svix-timestamp"), signature: h.get("svix-signature") }, body)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  try {
    return NextResponse.json({ result: await handleDeliveryEvent(event) });
  } catch (err) {
    console.error("[mailer] delivery event failed", { name: (err as Error)?.name });
    return NextResponse.json({ error: "Try again" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
