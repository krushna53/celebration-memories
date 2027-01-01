import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { MailerError } from "@/features/mailer/repository/types";
import { appOrigin } from "@/services/mailer/live-call";
import { mailerAllowed } from "@/services/mailer/access";
import { mailerTermsProblem } from "@/services/mailer/terms-gate";
import { completeConnection, isSocialProvider } from "@/services/mailer/social-accounts";

/**
 * Where LinkedIn / Instagram send the admin back after "Connect". Checks the
 * state cookie set by ../../connect/[provider]/route.ts, swaps the code for a
 * token (stored encrypted, services/mailer/social-accounts.ts) and returns to
 * the Social posts page. The company is the signed-in admin — never anything
 * from the URL.
 */
export const dynamic = "force-dynamic";

const STATE_COOKIE = "em_social_oauth";

function sameState(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const origin = await appOrigin();
  const url = new URL(req.url);
  const jar = await cookies();
  const saved = jar.get(STATE_COOKIE)?.value ?? "";
  const done = (query: string) => {
    const res = NextResponse.redirect(`${origin}/admin/mailer?view=social&${query}`);
    res.cookies.set(STATE_COOKIE, "", { path: "/api/mailer/social", maxAge: 0 });
    return res;
  };
  const fail = (message: string) => done(`social_error=${encodeURIComponent(message)}`);

  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.redirect(`${origin}/login`);
  if (!(await mailerAllowed(admin))) return NextResponse.redirect(`${origin}/admin`);
  const terms = await mailerTermsProblem(admin);
  if (terms) return fail(terms);
  if (!isSocialProvider(provider)) return fail("Unknown network.");
  if (url.searchParams.get("error")) {
    return fail(url.searchParams.get("error_description") ?? "The connection was cancelled.");
  }
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  if (!code || !state || !sameState(saved, `${provider}.${state}`)) return fail("The connection link expired. Click Connect again.");

  try {
    await completeConnection(admin.id, provider, code, origin);
    return done(`social_connected=${provider}`);
  } catch (err) {
    console.error("[mailer] social connect failed", { provider, name: (err as Error)?.name });
    return fail(err instanceof MailerError ? err.message : "Couldn't finish connecting. Please try again.");
  }
}
