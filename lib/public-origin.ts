import { SITE_URL } from "@/lib/constants";

/**
 * The site's public address for links and login metadata: the live domain
 * in production, or exactly the address the request came in on when
 * running locally. Claude checks that the connector address it was given
 * (localhost:3000 vs 127.0.0.1:3000) matches the address in our login
 * metadata, so locally we echo the Host header rather than guess.
 */
export function publicOrigin(request: Request): string {
  if (process.env.NODE_ENV === "development") {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    if (host && /^[a-z0-9.\-\[\]:]+$/i.test(host)) {
      const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
      return `${proto === "https" ? "https" : "http"}://${host}`;
    }
    return new URL(request.url).origin;
  }
  return SITE_URL.replace(/\/$/, "");
}

export const MCP_PATH = "/api/mcp/everymoment";
