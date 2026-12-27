/* eslint-disable @typescript-eslint/no-require-imports */
// Buying video tokens — run with: node --test tests/video-tokens.cjs (offline: Cashfree and the database are fakes)
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { createHmac } = require('node:crypto');
const { load, stubs } = require('./mailer-fakes.cjs');

const settings = { appId: 'app', secretKey: 'secret', environment: 'production' };
stubs.set('services/cashfree-settings', { cashfreeSettings: async () => ({ ...settings }) });
const alerts = [];
stubs.set('services/payment-alerts', { customerEmail: async (id) => `${id}@host.example`, withPaymentAlert: async (alert, fulfil) => (alerts.push(alert), fulfil()) });
stubs.set('services/consultations', { CONSULTATION_ORDER_PREFIX: 'consult_' });
for (const m of ['services/plan-orders', 'services/wedding-publication-orders', 'services/mailer/plan-orders'])
  stubs.set(m, { weddingOrderPrefix: 'wedding_', MAILER_ORDER_PREFIX: 'mailer_' });

// Just enough of supabase-js for services/video-tokens.ts.
const state = { orders: [], charges: [], wallet: new Map() };
const tables = { video_token_orders: () => state.orders, video_charges: () => state.charges };
function from(name) {
  const filters = [];
  let patch = null;
  const rows = () => tables[name]().filter((r) => filters.every((f) => f(r)));
  const done = () => { const r = rows(); if (patch) r.forEach((x) => Object.assign(x, patch)); return r; };
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (k, v) => (filters.push((r) => r[k] === v), q),
    gte: (k, v) => (filters.push((r) => r[k] >= v), q),
    update: (p) => ((patch = p), q),
    insert: async (r) => (state.orders.push({ status: 'pending', created_at: new Date().toISOString(), ...r }), { error: null }),
    maybeSingle: async () => ({ data: done().at(-1) ?? null, error: null }),
    then: (ok) => { const r = done(); return Promise.resolve({ data: r, count: r.length, error: null }).then(ok); },
  };
  return q;
}
const rpc = async (_, { target }) => {
  const o = state.orders.find((x) => x.id === target);
  if (o.status !== 'paid') { o.status = 'paid'; state.wallet.set(o.admin_id, (state.wallet.get(o.admin_id) ?? 0) + o.tokens); }
  return { data: o.status, error: null };
};
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({ from, rpc }) });

const cf = { orders: new Map(), down: false };
global.fetch = async (url, init = {}) => {
  const reply = (status, body) => new Response(JSON.stringify(body), { status });
  if (cf.down) return reply(500, {});
  if (init.method === 'POST') {
    const b = JSON.parse(init.body);
    const o = { order_id: b.order_id, order_status: 'ACTIVE', order_amount: b.order_amount, order_currency: b.order_currency, payment_session_id: `s_${b.order_id}`, sent: b };
    cf.orders.set(o.order_id, o);
    return reply(200, o);
  }
  const o = cf.orders.get(decodeURIComponent(String(url).split('/orders/')[1] ?? ''));
  return o ? reply(200, o) : reply(404, {});
};

const tokens = load('services/video-tokens');
const lib = load('lib/video-tokens');
const webhook = load('app/api/webhooks/cashfree/route');
const host = { id: 'host-a', email: 'a@host.example' };
const last = () => [...cf.orders.values()].at(-1);
const lastId = () => last().order_id.slice('vtoken_'.length);
beforeEach(() => { state.orders = []; state.charges = []; state.wallet.clear(); alerts.length = 0; cf.orders.clear(); cf.down = false; settings.environment = 'production'; });

test('tokens arrive only once Cashfree says it is paid, and only once', async () => {
  const { sessionId } = await tokens.startVideoTokenCheckout(host, 'medium', '98765 43210');
  assert.equal(sessionId, last().payment_session_id);
  assert.equal(last().sent.order_amount, 499);
  assert.equal(await tokens.reconcileVideoTokenOrder(lastId(), host.id), 'pending');
  assert.equal(state.wallet.get(host.id), undefined);
  last().order_status = 'PAID';
  assert.equal(await tokens.reconcileVideoTokenOrder(lastId(), host.id), 'paid');
  await tokens.reconcileVideoTokenOrder(lastId());
  assert.equal(state.wallet.get(host.id), 15);
  assert.deepEqual(alerts.map((a) => [a.reference, a.amountMinor, a.payer.email]), [[`video-tokens:${lastId()}`, 49_900, 'host-a@host.example']]);
});

test("someone else's order, a wrong amount and test payments give nothing", async () => {
  await tokens.startVideoTokenCheckout(host, 'small', '+919876543210');
  assert.equal(await tokens.reconcileVideoTokenOrder(lastId(), 'host-b'), null);
  Object.assign(last(), { order_status: 'PAID', order_amount: 1 });
  await assert.rejects(tokens.reconcileVideoTokenOrder(lastId()));
  Object.assign(last(), { order_amount: 199 });
  settings.environment = 'sandbox';
  await assert.rejects(tokens.reconcileVideoTokenOrder(lastId()));
  assert.equal(state.wallet.size, 0);
});

test('bad input, Cashfree being down, and unpaid orders', async () => {
  await assert.rejects(tokens.startVideoTokenCheckout(host, 'free-please', '9876543210'), /pack/);
  await assert.rejects(tokens.startVideoTokenCheckout(host, 'small', '123'), /mobile/);
  cf.down = true;
  await assert.rejects(tokens.startVideoTokenCheckout(host, 'small', '9876543210'), /payment page/);
  assert.equal(state.orders[0].status, 'expired');
  cf.down = false;
  await tokens.startVideoTokenCheckout(host, 'small', '9876543210');
  last().order_status = 'EXPIRED';
  assert.equal(await tokens.reconcileVideoTokenOrder(lastId()), 'expired');
});

test("tokens aren't sold while Shotstack refuses our renders", async () => {
  state.charges.push({ created_at: new Date().toISOString(), refund_reason: 'Shotstack rejected the render request: Payment Required' });
  assert.equal(await tokens.videoTokensOnSale(), false);
  await assert.rejects(tokens.startVideoTokenCheckout(host, 'small', '9876543210'), /paused/);
  state.charges.push({ created_at: new Date().toISOString(), refund_reason: null });
  assert.equal(await tokens.videoTokensOnSale(), true);
});

test('the signed webhook adds the tokens; a forged one does not', async () => {
  await tokens.startVideoTokenCheckout(host, 'large', '9876543210');
  last().order_status = 'PAID';
  const raw = JSON.stringify({ data: { order: { order_id: last().order_id } } });
  const time = String(Date.now());
  const post = (signature) => webhook.POST(new Request('https://x.test', { method: 'POST', body: raw, headers: { 'x-webhook-timestamp': time, 'x-webhook-signature': signature } }));
  assert.equal((await post('forged')).status, 401);
  assert.equal(state.wallet.size, 0);
  assert.equal((await post(createHmac('sha256', 'secret').update(time + raw).digest('base64'))).status, 200);
  assert.equal(state.wallet.get(host.id), 40);
});

test('lengths, prices and wording agree between the site and the render functions', () => {
  assert.deepEqual([1, 30, 35, 36, 60, 65, 66].map(lib.videoTokensFor), [1, 1, 1, 2, 2, 2, 3]);
  const shared = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('supabase/functions/_shared/video-charge.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: shared, console });
  const edit = (...clips) => ({ timeline: { tracks: [{ clips }, { clips: [{ start: 0, length: 4 }] }] } });
  assert.equal(shared.editSeconds(edit({ start: 0, length: 5 }, { start: 5, length: 2.5 })), 7.5);
  assert.equal(shared.editSeconds(edit({ start: 0, length: 'auto' })), null);
  for (const m of ['Shotstack rejected it: Payment Required', 'Bad image']) assert.equal(shared.friendlyRenderError(m), lib.friendlyRenderError(m));
});

test('the slideshow page works out the same length the renderer is charged for', () => {
  const run = (file) => { const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports, console }); return exports; };
  const { buildSlideshowEdit, MAX_SLIDES } = run('supabase/functions/generate-slideshow-video/edit.ts');
  const { editSeconds } = run('supabase/functions/_shared/video-charge.ts');
  for (let s = 1; s <= 6; s += 0.5) for (let n = 1; n <= MAX_SLIDES; n++) {
    const slides = Array.from({ length: n }, () => ({ url: 'p', captionTitle: null, captionSubtitle: null }));
    const edit = buildSlideshowEdit({ slides, secondsPerPhoto: s, audioUrl: null, showCaptions: false, theme: {} });
    assert.equal(lib.slideshowSeconds(n, s), editSeconds(edit), `${n} photos at ${s}s`);
  }
  assert.equal(lib.videoTokensFor(lib.slideshowSeconds(26, 2)), 2);
});
