import { NextResponse, type NextRequest } from "next/server";
import { inviteCookie, tokenHash, validToken } from "@/features/client-access/server";

export function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const valid = validToken.test(token);
  const response = NextResponse.redirect(new URL(valid ? "/client-access" : "/client-access?invalid=1", request.url), 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (valid) {
    response.cookies.set(inviteCookie, tokenHash(token), {
      httpOnly: true, secure: request.nextUrl.protocol === "https:",
      sameSite: "lax", path: "/client-access", maxAge: 86400,
    });
  }
  return response;
}
