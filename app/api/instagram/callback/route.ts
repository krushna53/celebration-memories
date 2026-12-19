import { NextResponse, type NextRequest } from "next/server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { saveSocialConnection } from "@/services/social-connections";
import { IG_STATE_COOKIE, exchangeInstagramCode, fetchInstagramProfile } from "@/lib/instagram-oauth";
import { safeReturnTo } from "@/lib/linkedin-oauth";
import { publicOrigin } from "@/lib/public-origin";
import { SITE_URL } from "@/lib/constants";

export const dynamic = "force-dynamic";

/** Where a connect can have started: the live site, or (when developing) localhost. */
function allowedHome(origin: string): boolean {
  if (origin === SITE_URL.replace(/\/$/, "")) return true;
  return process.env.NODE_ENV === "development" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

/** Step 2 of "Connect Instagram": Meta sends the user back here; save their (encrypted) token in Firebase. */
export async function GET(request: NextRequest) {
  // Locally this is the address the browser used (e.g. an https tunnel), so it matches the redirect URL saved in Meta.
  const origin = publicOrigin(request);
  const params = request.nextUrl.searchParams;

  let saved: { state?: string; userId?: string; returnTo?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get(IG_STATE_COOKIE)?.value ?? "{}");
  } catch {
    saved = {};
  }
  // Meta can only call back to an https address. When testing locally through a
  // tunnel, the connect started on http://localhost (where the browser's cookies
  // are), so pass the reply back there once to finish.
  if (!saved.state && !params.get("bounced")) {
    const encoded = (params.get("state") ?? "").split(".")[1];
    let home = "";
    try {
      home = encoded ? Buffer.from(encoded, "base64url").toString("utf8") : "";
    } catch {
      home = "";
    }
    if (home && allowedHome(home)) {
      const next = new URLSearchParams(params);
      next.set("bounced", "1");
      return NextResponse.redirect(`${home}/api/instagram/callback?${next}`);
    }
  }

  const returnTo = safeReturnTo(saved.returnTo);
  const finish = (result: string) => {
    const res = NextResponse.redirect(new URL(`${returnTo}${returnTo.includes("?") ? "&" : "?"}${result}`, origin));
    res.cookies.set(IG_STATE_COOKIE, "", { path: "/api/instagram", maxAge: 0 });
    return res;
  };

  if (params.get("error")) return finish("ig_error=cancelled");
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !saved.state || state !== saved.state) return finish("ig_error=expired");

  const admin = await getCurrentAdmin();
  if (!admin || admin.id !== saved.userId) return finish("ig_error=signed_out");

  try {
    const token = await exchangeInstagramCode(origin, code);
    const profile = await fetchInstagramProfile(token.accessToken);
    if (!profile) return finish("ig_error=no_account");
    const result = await saveSocialConnection({
      userId: admin.id,
      provider: "instagram",
      memberId: profile.igUserId,
      displayName: profile.username ? `@${profile.username}` : null,
      accessToken: token.accessToken,
      scopes: null,
      expiresInSeconds: token.expiresIn,
    });
    return finish(result.success ? "ig_connected=1" : "ig_error=save_failed");
  } catch (err) {
    console.error("Instagram connect failed:", err instanceof Error ? err.message : err);
    return finish("ig_error=failed");
  }
}
