// Pay to download: the price comes from the server, and only Cashfree's own answer unlocks a design.
// A fake Cashfree and an in-memory store; nothing is sent anywhere.
import test from "node:test";
import assert from "node:assert/strict";
import { serveStudioOrder, studioOrderId, studioPrice, UNLOCK_DAYS } from "../lib/studio-orders.mjs";

const SITE = "https://everymoment.in";
const NOW = Date.UTC(2026, 11, 23);
function setup({ environment = "production", configured = true, allowSandbox = false } = {}) {
  const rows = new Map(), remote = new Map(), created = [];
  const deps = {
    siteUrl: SITE, allowSandbox, now: NOW,
    store: { get: async (id) => rows.get(id) ?? null, set: async (id, o) => void rows.set(id, o) },
    cashfree: {
      environment, configured,
      create: async (o) => { created.push(o); remote.set(o.orderId, { order_id: o.orderId, order_status: "ACTIVE", order_amount: o.amount, payment_session_id: "sess" }); return remote.get(o.orderId); },
      get: async (id) => { if (!remote.has(id)) throw new Error("down"); return remote.get(id); },
      isPaid: (r, e) => r.order_status === "PAID" && r.order_id === e.orderId && r.order_amount === e.amount,
    },
  };
  const post = (body, headers = {}) => serveStudioOrder(new Request(`${SITE}/api/studio-orders`, { method: "POST", headers, body: JSON.stringify(body) }), deps);
  const get = (id, at = NOW) => serveStudioOrder(new Request(`${SITE}/api/studio-orders/${id}`), { ...deps, now: at });
  return { rows, remote, created, post, get };
}
const reel = { maker: "reel", format: "video", design: "some-premium-design", kind: "journey", phone: "98765 43210" };

test("the price is the server's, whatever the browser sends", async () => {
  const s = setup();
  const r = await s.post({ ...reel, amount: 1, price: 1 });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).amount, studioPrice(reel));
  assert.equal(s.created[0].amount, studioPrice(reel));
  assert.equal(studioPrice({ maker: "card", design: "some-premium-design" }), 499);
});

test("a design unlocks only once Cashfree says the order is paid, for 30 days", async () => {
  const s = setup();
  const { id } = await (await s.post(reel)).json();
  assert.equal((await (await s.get(id)).json()).status, "pending");
  const order = s.remote.get(studioOrderId(id));
  order.order_status = "PAID"; order.order_amount = 1;
  assert.notEqual((await (await s.get(id)).json()).status, "paid", "wrong amount");
  order.order_amount = studioPrice(reel);
  assert.equal((await (await s.get(id)).json()).status, "paid");
  s.remote.clear();
  assert.equal((await (await s.get(id, NOW + 86_400_000)).json()).status, "paid", "remembered");
  assert.equal((await (await s.get(id, NOW + (UNLOCK_DAYS + 1) * 86_400_000)).json()).status, "closed");
});

test("an expired order is closed, an unreachable Cashfree never unlocks, unknown ids are 404", async () => {
  const s = setup();
  const { id } = await (await s.post(reel)).json();
  s.remote.get(studioOrderId(id)).order_status = "EXPIRED";
  assert.equal((await (await s.get(id)).json()).status, "closed");
  s.remote.clear();
  assert.equal((await s.get(id)).status, 503);
  assert.equal((await s.get("../../secret")).status, 404);
  assert.equal((await s.get(crypto.randomUUID())).status, 404);
});

test("no payment is opened without keys, in test mode on the live site, from another site or with bad details", async () => {
  assert.equal((await setup({ configured: false }).post(reel)).status, 503);
  assert.equal((await setup({ environment: "sandbox" }).post(reel)).status, 503);
  assert.equal((await setup({ environment: "sandbox", allowSandbox: true }).post(reel)).status, 201);
  const s = setup();
  assert.equal((await s.post(reel, { origin: "https://evil.example" })).status, 403);
  assert.equal((await s.post({ ...reel, phone: "123" })).status, 400);
  assert.equal((await s.post({ ...reel, maker: "other" })).status, 400);
  assert.equal(s.created.length, 0);
});

test("the phone number is not stored, and the order id fits Cashfree but not the plan webhook", async () => {
  const s = setup();
  const { id } = await (await s.post(reel)).json();
  assert.ok(!JSON.stringify([...s.rows.values()]).includes("98765"));
  assert.match(studioOrderId(id), /^[A-Za-z0-9_-]{3,45}$/);
  assert.doesNotMatch(studioOrderId(id), /^em_[a-f0-9]{32}$/);
  assert.equal(new URL(s.created[0].returnUrl).origin, SITE);
});
