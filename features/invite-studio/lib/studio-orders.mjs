// Pay to download in the card and reel makers: one Cashfree order per design, no account needed.
//   POST /api/studio-orders { phone, maker, format, design, kind } → { id, sessionId, mode, amount }
//   GET  /api/studio-orders/<id> → { status: "paid" | "pending" | "closed", product, amount, paidUntil?, sessionId? }
// The price always comes from lib/plans.js, never from the browser, and "paid" is only ever what Cashfree itself
// answers for the order. The random order id is the buyer's proof of purchase (like the site's other tokens).
// Cards and reels are drawn in the browser, so this guards the download buttons; the previews carry a watermark.
import { randomUUID } from "node:crypto";
import { cardDownloadPrice, reelDownloadPrice } from "./plans.js";

export const UNLOCK_DAYS = 30;
const DAY = 86_400_000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reply = (status, data) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
/** Cashfree's order id; not shaped like the plan ("em_<hex>") or wedding ("wedding_…") orders, so their webhook skips it. */
export const studioOrderId = (id) => `em_studio_${id.replaceAll("-", "")}`;

/** What is being bought, cleaned up; null when it is not something the makers sell. */
export function studioProduct(body) {
  const design = String(body?.design ?? "");
  if (!/^[a-z0-9-]{2,80}$/.test(design)) return null;
  if (body.maker === "card" && ["card", "video"].includes(body.format)) return { maker: "card", format: body.format, design, kind: "" };
  if (body.maker === "reel" && /^[a-z]{2,20}$/.test(body.kind ?? "")) return { maker: "reel", format: "video", design, kind: body.kind };
  return null;
}
export const studioPrice = (p) => (p.maker === "reel" ? reelDownloadPrice(p.kind, p.design) : cardDownloadPrice(p.design)).amount;

/**
 * store: { get(key) → object | null, set(key, object) }
 * cashfree: { environment, configured, create({ orderId, idempotencyKey, amount, … }), get(orderId), isPaid(order, expected) }
 * allowSandbox: test-mode payments may unlock downloads (never on the live site).
 */
export async function serveStudioOrder(request, { store, cashfree, siteUrl, allowSandbox = false, now = Date.now() }) {
  const url = new URL(request.url);
  const usable = cashfree.configured && (cashfree.environment === "production" || allowSandbox);

  if (request.method === "GET") {
    const id = url.pathname.replace(/\/$/, "").split("/").at(-1);
    const order = ID.test(id) ? await store.get(id) : null;
    if (!order) return reply(404, { error: "Payment not found." });
    const { product, amount } = order;
    const paid = (paidAt) => {
      const paidUntil = paidAt + UNLOCK_DAYS * DAY;
      return reply(200, now < paidUntil ? { status: "paid", product, amount, paidUntil } : { status: "closed", product, amount });
    };
    if (order.paidAt) return paid(order.paidAt);
    if (!usable || order.environment !== cashfree.environment) return reply(503, { error: "Payments are unavailable right now." });
    let remote;
    try { remote = await cashfree.get(studioOrderId(id)); }
    catch { return reply(503, { error: "Could not check the payment. Try again in a moment." }); }
    if (cashfree.isPaid(remote, { orderId: studioOrderId(id), amount, currency: "INR" })) {
      await store.set(id, { ...order, paidAt: now });
      return paid(now);
    }
    if (remote.order_status === "ACTIVE") return reply(200, { status: "pending", product, amount, sessionId: remote.payment_session_id, mode: order.environment });
    return reply(200, { status: "closed", product, amount });
  }

  if (request.method !== "POST") return reply(405, { error: "Unsupported request." });
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin) return reply(403, { error: "This request must come from the invitation site." });
  if (!usable) return reply(503, { error: "Online payment is not available right now. Please contact us on WhatsApp." });
  let body;
  try {
    const text = await request.text();
    if (text.length > 2000) return reply(413, { error: "Request is too large." });
    body = JSON.parse(text);
  } catch { return reply(400, { error: "Invalid request." }); }
  const product = studioProduct(body);
  if (!product) return reply(400, { error: "Choose a design first." });
  const digits = String(body.phone ?? "").replace(/[\s()-]/g, "");
  if (!/^\+?[0-9]{10,15}$/.test(digits)) return reply(400, { error: "Enter a valid mobile number." });

  const id = randomUUID(), amount = studioPrice(product);
  const back = product.maker === "reel" ? "reels/create" : "create";
  // Saved first: a payment must never exist without its record. The phone number stays with Cashfree only.
  await store.set(id, { product, amount, environment: cashfree.environment, created: now });
  try {
    const remote = await cashfree.create({
      orderId: studioOrderId(id), idempotencyKey: id, amount, currency: "INR",
      customerId: `studio_${id.replaceAll("-", "")}`, customerPhone: digits,
      returnUrl: `${siteUrl}/weddings/${back}?order=${id}`,
      expiresAt: new Date(now + 30 * 60_000).toISOString(),
    });
    return reply(201, { id, sessionId: remote.payment_session_id, mode: cashfree.environment, amount });
  } catch { return reply(502, { error: "Could not open the payment. Please try again." }); }
}
