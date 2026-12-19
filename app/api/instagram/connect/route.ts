import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { IG_STATE_COOKIE, instagramAuthorizeUrl, instagramOAuthConfigured } from "@/lib/instagram-oauth";
import { safeReturnTo } from "@/lib/linkedin-oauth";
import { publicOrigin } from "@/lib/public-origin";
import { tokenCryptoConfigured } from "@/lib/token-crypto";

export const dynamic = "force-dynamic";

/** Step 1 of "Connect Instagram": send the signed-in user to Instagram to approve. */
export async function GET(request: NextRequest) {
  // Locally this is the address the browser used (e.g. an https tunnel), so it matches the redirect URL saved in Meta.
  const origin = publicOrigin(request);
  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  const back = (error: string) => NextResponse.redirect(new URL(`${returnTo}${returnTo.includes("?") ? "&" : "?"}ig_error=${error}`, origin));

  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.redirect(new URL("/login", origin));
  if (!instagramOAuthConfigured() || !tokenCryptoConfigured()) return back("not_configured");

  // The state also carries the address this started on, so a reply that lands on a
  // different address (a local https tunnel) can be sent back here to finish.
  const state = `${randomBytes(24).toString("base64url")}.${Buffer.from(origin).toString("base64url")}`;
  const res = NextResponse.redirect(instagramAuthorizeUrl(origin, state));
  // The state ties Instagram's reply to this browser and this user (CSRF protection).
  res.cookies.set(IG_STATE_COOKIE, JSON.stringify({ state, userId: admin.id, returnTo }), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/api/instagram",
    maxAge: 600,
  });
  return res;
}
