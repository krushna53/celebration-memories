import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";

import { getCurrentAdmin } from "@/services/admin-auth";
import { MailerError } from "@/features/mailer/repository/types";
import { appOrigin } from "@/services/mailer/live-call";
import { mailerAllowed } from "@/services/mailer/access";
import { mailerTermsProblem } from "@/services/mailer/terms-gate";
import { authorizeUrl, isSocialProvider, socialConfigured } from "@/services/mailer/social-accounts";

/**
 * Event Mailer → Social posts → "Connect": sends the signed-in company admin
 * to LinkedIn / Instagram to approve posting. A random state goes in a
 * short-lived httpOnly cookie and is checked when they come back
 * (../../callback/[provider]/route.ts), so a forged callback is refused.
 *
 * Links from the Claude connector carry `?for=<company>`: if the browser is
 * signed in as a different company, nothing is connected — the account would
 * otherwise land in the wrong Mailer.
 */
export const dynamic = "force-dynamic";

const STATE_COOKIE = "em_social_oauth";

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const origin = await appOrigin();
  const back = (error: string) => NextResponse.redirect(`${origin}/admin/mailer?view=social&social_error=${encodeURIComponent(error)}`);

  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.redirect(`${origin}/login`);
  if (!(await mailerAllowed(admin))) return NextResponse.redirect(`${origin}/admin`);
  const forCompany = new URL(req.url).searchParams.get("for");
  if (forCompany && forCompany !== admin.id) {
    return back("You're signed in to a different EveryMoment account than the one Claude uses. Sign out, sign in with that account, then open the link again.");
  }
  const terms = await mailerTermsProblem(admin);
  if (terms) return back(terms);
  if (!isSocialProvider(provider)) return back("Unknown network.");
  if (!(await socialConfigured(provider, admin.id))) return back(`${provider === "linkedin" ? "LinkedIn" : "Instagram"} isn't set up on the server yet.`);

  const state = randomBytes(24).toString("hex");
  let target: string;
  try {
    target = await authorizeUrl(provider, origin, state, admin.id);
  } catch (err) {
    return back(err instanceof MailerError ? err.message : "Couldn't start connecting. Please try again.");
  }
  const res = NextResponse.redirect(target);
  res.cookies.set(STATE_COOKIE, `${provider}.${state}`, {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/api/mailer/social",
    maxAge: 600,
  });
  return res;
}
