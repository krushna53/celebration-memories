import { SITE_URL } from "@/lib/constants";

/**
 * True when a form post comes from one of our own pages: the live site, or the host this request reached (a deploy
 * preview, localhost). Browsers always send the page's real origin, so another website's page never matches.
 */
export function isOwnOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  if (origin === new URL(SITE_URL).origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return new URL(origin).host === host;
}
