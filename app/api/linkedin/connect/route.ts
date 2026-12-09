import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { STATE_COOKIE, authorizeUrl, linkedInOAuthConfigured, safeReturnTo } from "@/lib/linkedin-oauth";
import { tokenCryptoConfigured } from "@/lib/token-crypto";

export const dynamic = "force-dynamic";

/** Step 1 of "Connect LinkedIn": send the signed-in user to LinkedIn to approve. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  const back = (error: string) => NextResponse.redirect(new URL(`${returnTo}${returnTo.includes("?") ? "&" : "?"}li_error=${error}`, origin));

  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.redirect(new URL("/login", origin));
  if (!linkedInOAuthConfigured() || !tokenCryptoConfigured()) return back("not_configured");

  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(origin, state));
  // The state ties LinkedIn's reply to this browser and this user (CSRF protection).
  res.cookies.set(STATE_COOKIE, JSON.stringify({ state, userId: admin.id, returnTo }), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/api/linkedin",
    maxAge: 600,
  });
  return res;
}
