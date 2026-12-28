// Per-IP limit for the paid Grok endpoints (/api/ai-video, /api/envelope-video), like the old site's Netlify
// function config (30 requests a minute per IP). Kept in this server instance's memory, so it is a
// best-effort brake against a runaway loop or a script; the durable money caps are the owner code and the
// envelope film's daily limit. Only POSTs count: the browser polls job status with GETs.
const hits = new Map();

/** A 429 response when this IP has sent more than `limit` POSTs in the last `windowMs`, else null. */
export function tooManyRequests(request, { limit = 30, windowMs = 60_000, now = Date.now() } = {}) {
  if (request.method !== "POST") return null;
  const ip = (request.headers.get("x-nf-client-connection-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "local").trim();
  if (hits.size > 5000) hits.clear(); // never grows without bound
  const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (recent.length <= limit) return null;
  return Response.json({ error: "Too many requests. Wait a minute and try again." }, { status: 429, headers: { "retry-after": "60", "cache-control": "no-store" } });
}
