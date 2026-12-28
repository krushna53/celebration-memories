import "server-only";
import { NextResponse } from "next/server";

import { submitRsvpAction } from "@/features/rsvp/actions";
import type { ConfiguredRsvpValues } from "@/features/rsvp/rsvp-config-fields";
import { getInviteeByToken } from "@/services/invitees";
import { logRsvpStarted } from "@/services/tracking";

export const dynamic = "force-dynamic";

/**
 * Public, token-gated RSVP submission for the companion mobile app. Goes
 * through the website's own submitRsvpAction, so the host's custom form,
 * the confirmation email, host notifications and WhatsApp opt-in apply
 * here too. That action re-validates everything against the event's form,
 * and re-resolves the guest from the token (an inviteeId is never accepted).
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { token, ...values } = (body ?? {}) as { token?: string } & ConfiguredRsvpValues;
  if (!token || typeof token !== "string") {
    return NextResponse.json({ error: "Missing invitation token." }, { status: 400 });
  }

  const found = await getInviteeByToken(token);
  if (!found) {
    return NextResponse.json({ error: "This invitation link is not valid." }, { status: 404 });
  }

  await logRsvpStarted(found.event.id, "token");

  const result = await submitRsvpAction(token, values);
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 422 });
  }
  return NextResponse.json({ success: true });
}
