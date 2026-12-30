import type { NextConfig } from "next";

/**
 * Baseline security headers on every response.
 * - Referrer-Policy matters most here: guest invite links carry their token
 *   in the path (/invite/7FQ2KD91), and without it the full URL would be
 *   sent to every third party a page links to or embeds (Maps, YouTube…).
 * - frame-ancestors 'self' stops other sites framing our pages (clickjacking)
 *   while keeping our own template-preview iframe working.
 * - Camera/microphone stay allowed for our own origin (in-browser video,
 *   audio and voice recording); geolocation, USB and similar are off.
 * - A full script/style CSP is deliberately not set yet: the site loads
 *   Clarity, Google, Instagram, Stripe, Razorpay and YouTube, and a too-strict
 *   policy would break payments or embeds without warning.
 */
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=(), usb=(), serial=(), bluetooth=(), interest-cohort=()",
  },
];

const nextConfig: NextConfig = {
  // read while building on Netlify: a deploy preview's share pictures come from the preview itself (features/weddings/share-image.ts)
  env: { SHARE_IMAGE_ORIGIN: process.env.CONTEXT && process.env.CONTEXT !== "production" ? process.env.DEPLOY_PRIME_URL ?? "" : "" },
  // The design galleries used to live under the Punjabi demo event and /samples; old links keep working.
  // Every EveryMoment Wedding page now lives under /weddings (features/invite-studio/lib/routes.mjs);
  // the old wedding URLs redirect there. Not moved: /wedding/<slug> (published websites), /i/<id>,
  // /reels/<shareToken> (guest reels) and /api/*.
  async redirects() {
    const WI = "/weddings";
    const moved: [string, string][] = [
      ["/designs/wedding", "/designs"], ["/designs/wedding/:path*", "/designs/:path*"],
      ["/cards", "/cards"], ["/cards/pricing", "/pricing"],
      ["/create", "/create"], ["/create/:path*", "/create/:path*"], ["/create-my-invitation", "/create-my-invitation"],
      ["/reels", "/reels"], ["/reels/create", "/reels/create"], ["/reels/ai", "/reels/ai"],
      ["/reels/stories", "/reels/stories"], ["/reels/stories/:id", "/reels/stories/:id"],
      ["/wedding-websites", "/websites"], ["/wedding-websites/:path*", "/websites/:path*"],
      ["/wedding-journey-demo", "/journey-demo"], ["/preview", "/preview"],
    ];
    return [
      { source: "/designs", destination: `${WI}/designs`, permanent: false },
      { source: "/events/simran-arjun-punjabi-wedding/edit", destination: "/events/wedding/edit", permanent: true },
      { source: "/events/simran-arjun-punjabi-wedding/designs/:path*", destination: `${WI}/designs/:path*`, permanent: true },
      // the wedding pages' first address, and the bare /wedding (published websites stay at /wedding/<slug>)
      { source: "/wedding-invitations", destination: WI, permanent: false },
      { source: "/wedding-invitations/:path*", destination: `${WI}/:path*`, permanent: false },
      { source: "/wedding", destination: WI, permanent: false },
      { source: "/wedding-websites/demo-card", destination: `${WI}/websites/wedding-nikhil-rhea`, permanent: false },
      { source: `${WI}/websites/demo-card`, destination: `${WI}/websites/wedding-nikhil-rhea`, permanent: false },
      { source: "/samples", destination: "/designs/others", permanent: true },
      ...moved.map(([source, to]) => ({ source, destination: WI + to, permanent: true })),
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS },
      // Regional wedding invite art: cached a week in the browser (file names carry no hash, so not immutable)
      { source: "/punjabi-wedding/regional/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
      ...["events", "designs", "weddings/designs", "invite", "event-day", "session", "share", "games", "plan", "reels", "p", "media", "event-access", "client-access", "client-dashboard", "admin", "api/mobile", "api/support-access"].map(route => ({ source: `/${route}/:path*`, headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Netlify-CDN-Cache-Control", value: "no-store" },
      ] })),
    ];
  },
  images: {
    // Protected images need the viewer session; shared optimization strips it.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
    ],
    // Signed private-media links (lib/media-url.ts) carry their expiry and
    // signature in the query string; every other local image has none.
    localPatterns: [{ pathname: "/media/**" }, { pathname: "/**", search: "" }],
  },
};

export default nextConfig;
