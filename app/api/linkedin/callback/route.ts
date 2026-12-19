import { NextResponse, type NextRequest } from "next/server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { saveSocialConnection } from "@/services/social-connections";
import { STATE_COOKIE, exchangeCode, fetchMember, safeReturnTo } from "@/lib/linkedin-oauth";

export const dynamic = "force-dynamic";

/** Step 2 of "Connect LinkedIn": LinkedIn sends the user back here; save their (encrypted) token. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const params = request.nextUrl.searchParams;

  let saved: { state?: string; userId?: string; returnTo?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get(STATE_COOKIE)?.value ?? "{}");
  } catch {
    saved = {};
  }
  const returnTo = safeReturnTo(saved.returnTo);
  const finish = (result: string) => {
    const res = NextResponse.redirect(new URL(`${returnTo}${returnTo.includes("?") ? "&" : "?"}${result}`, origin));
    res.cookies.set(STATE_COOKIE, "", { path: "/api/linkedin", maxAge: 0 });
    return res;
  };

  if (params.get("error")) return finish("li_error=cancelled");
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !saved.state || state !== saved.state) return finish("li_error=expired");

  const admin = await getCurrentAdmin();
  if (!admin || admin.id !== saved.userId) return finish("li_error=signed_out");

  try {
    const token = await exchangeCode(origin, code);
    if (token.scope && !token.scope.split(/[ ,]+/).includes("w_member_social")) return finish("li_error=no_permission");
    const member = await fetchMember(token.accessToken);
    const result = await saveSocialConnection({
      userId: admin.id,
      provider: "linkedin",
      memberId: member.memberId,
      displayName: member.name,
      accessToken: token.accessToken,
      scopes: token.scope,
      expiresInSeconds: token.expiresIn,
    });
    return finish(result.success ? "li_connected=1" : "li_error=save_failed");
  } catch (err) {
    console.error("LinkedIn connect failed:", err instanceof Error ? err.message : err);
    return finish("li_error=failed");
  }
}
