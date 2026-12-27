import { NextResponse } from "next/server";

/**
 * Where Cashfree sends the customer after approving automatic payments. It
 * comes back with a form POST from Cashfree's site, which a page can't answer
 * and which arrives without the login cookie, so this turns it into an
 * ordinary visit to Plan & usage. Nothing in the form is used: that page asks
 * Cashfree itself (services/mailer/plan-autopay.ts).
 */
function back(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const query = /^[\da-f-]{36}$/.test(id) ? `&autopay=${id}` : "";
  return new NextResponse(null, { status: 303, headers: { Location: `/admin/mailer?view=plan${query}`, "Cache-Control": "no-store" } });
}

export const GET = back;
export const POST = back;
