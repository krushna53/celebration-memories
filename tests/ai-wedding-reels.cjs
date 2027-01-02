/* eslint-disable @typescript-eslint/no-require-imports */
// AI wedding reels: the catalogue, the customer's details, and the ₹999 order. Run: node tests/ai-wedding-reels.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, stubs } = require('./mailer-fakes.cjs');

// --- an in-memory ai_reel_orders table, and a Cashfree we control -----------
const rows = [];
function query() {
  const filters = []; let change = null; let added = null; let head = false;
  const run = () => {
    if (added) { const row = { status: 'pending', currency: 'INR', paid_at: null, created_at: new Date().toISOString(), ...added }; rows.push(row); return [row]; }
    const found = rows.filter((r) => filters.every((f) => f(r)));
    if (change) found.forEach((r) => Object.assign(r, change));
    return found;
  };
  const q = {
    select: (_, o) => { head = Boolean(o?.head); return q; },
    insert: (v) => { added = structuredClone(v); return q; },
    update: (v) => { change = structuredClone(v); return q; },
    eq: (k, v) => { filters.push((r) => r[k] === v); return q; },
    neq: (k, v) => { filters.push((r) => r[k] !== v); return q; },
    gte: (k, v) => { filters.push((r) => r[k] >= v); return q; },
    in: (k, v) => { filters.push((r) => v.includes(r[k])); return q; },
    single: async () => ({ data: structuredClone(run()[0]), error: null }),
    maybeSingle: async () => ({ data: structuredClone(run()[0] ?? null), error: null }),
    then: (ok, no) => Promise.resolve().then(() => { const r = run(); return head ? { count: r.length, error: null } : { data: structuredClone(r), error: null }; }).then(ok, no),
  };
  return q;
}
const remote = new Map(); const alerts = []; const emails = []; const settings = { appId: 'a', secretKey: 's', environment: 'production' };
let down = false;
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({ from: (t) => { assert.equal(t, 'ai_reel_orders'); return query(); } }) });
stubs.set('services/cashfree-settings', { cashfreeSettings: async () => settings });
stubs.set('services/payment-alerts', { withPaymentAlert: async (info, run) => { alerts.push(info); return run(); } });
stubs.set('lib/email', { sendReelOrderEmail: async (m) => void emails.push(m) });
stubs.set('lib/cashfree', {
  createCashfreeOrder: async (o) => { if (down) throw new Error('down'); const r = { order_id: o.orderId, order_status: 'ACTIVE', payment_session_id: 'sess', order_amount: o.amount, order_currency: o.currency, sent: o }; remote.set(o.orderId, r); return r; },
  getCashfreeOrder: async (id) => { const r = remote.get(id); if (!r) throw new Error('Cashfree (404)'); return r; },
  isCashfreeOrderPaid: (r, e) => r.order_status === 'PAID' && r.order_id === e.orderId && r.order_amount === e.amount && r.order_currency === e.currency,
});

const lib = load('lib/ai-wedding-reels');
const orders = load('services/ai-wedding-reels');
const tests = [];
const test = (name, run) => tests.push([name, run]);
const [udaipur, jaipur] = lib.REELS;
const mine = (reel = jaipur) => ({ ...structuredClone(reel.sample.en), first: 'Asha', second: 'Rohan' });
const buy = (over = {}) => orders.orderReel({ slug: jaipur.slug, details: mine(), name: 'Asha', email: 'asha@example.com', phone: '9000000000', ipHash: `ip${Math.random()}`, ...over });

test('there is one sample and at least ten other places, each with its files', () => {
  assert.ok(lib.REELS.length >= 11);
  assert.equal(new Set(lib.REELS.map((r) => r.slug)).size, lib.REELS.length);
  const at = (f) => path.join(__dirname, '../public', f);
  for (const reel of lib.REELS) {
    for (const s of reel.scenes) for (const ext of ['mp4', 'jpg']) assert.ok(fs.existsSync(at(`ai-wedding-reels/${s.id}.${ext}`)), `${s.id}.${ext}`);
    const fixed = reel.scenes.filter((s) => !s.optional).length;
    for (let n = fixed; n <= reel.scenes.length; n++) assert.ok(fs.existsSync(at(lib.reelMusic(n))), lib.reelMusic(n));
  }
});
test('every sample is valid in both languages and survives a language switch', () => {
  for (const reel of lib.REELS) for (const lang of ['en', 'hi']) {
    const parsed = lib.parseReelDetails(reel, reel.sample[lang]);
    assert.ok(parsed.success, `${reel.slug} ${lang}: ${parsed.error}`);
    assert.ok(lib.hasSampleNames(reel, reel.sample[lang]));
  }
  const switched = lib.switchReelLang(jaipur, mine(), 'hi');
  assert.equal(switched.lang, 'hi'); assert.equal(switched.first, 'Asha');
  assert.equal(switched.intro, jaipur.sample.hi.intro);
});
test('bad details are refused', () => {
  for (const bad of [null, {}, { ...mine(), first: '' }, { ...mine(), first: 'x'.repeat(500) }, { ...mine(), date: '2027-13-45' }]) assert.equal(lib.parseReelDetails(jaipur, bad).success, false);
});
test('leaving a function out makes the film shorter', () => {
  const d = mine(udaipur); const all = lib.activeScenes(udaipur, d).length;
  d.scenes['udaipur-haldi'].on = false;
  assert.equal(lib.activeScenes(udaipur, d).length, all - 1);
  assert.equal(lib.reelSeconds(all) - lib.reelSeconds(all - 1), lib.SCENE_STEP);
});
test('an order costs ₹999 whatever the browser sends, and returns to its own page', async () => {
  const { token } = await buy({ amount: 1 });
  const row = rows.at(-1); const { sent } = remote.get(`aireel_${row.id}`);
  assert.equal(row.amount_paise, 99_900); assert.equal(sent.amount, 999);
  assert.ok(sent.returnUrl.endsWith(`/ai-wedding-reels/order/${token}`));
});
test("the sample couple's names, an unknown reel, and no Cashfree are refused", async () => {
  const count = rows.length;
  await assert.rejects(buy({ details: jaipur.sample.en }), /sample couple/);
  await assert.rejects(buy({ slug: 'nowhere' }), /choose a reel/);
  settings.appId = ''; await assert.rejects(buy(), /isn't available/); settings.appId = 'a';
  assert.equal(rows.length, count);
});
test('nobody gets a reel without a verified payment', async () => {
  const { token } = await buy(); const row = rows.at(-1); const r = remote.get(`aireel_${row.id}`);
  assert.equal((await orders.checkReelOrder(token)).status, 'pending');
  await assert.rejects(orders.saveReelDetails(token, mine()), /can't be changed/);
  Object.assign(r, { order_status: 'PAID', order_amount: 1 });
  await assert.rejects(orders.reconcileReelOrder(row.id), /doesn't match/);
  assert.equal(row.status, 'pending');
});
test('a payment unlocks the order once, with one email and the right link', async () => {
  const { token } = await buy(); const row = rows.at(-1); emails.length = 0;
  remote.get(`aireel_${row.id}`).order_status = 'PAID';
  await Promise.all([orders.reconcileReelOrder(row.id), orders.reconcileReelOrder(row.id), orders.checkReelOrder(token)]);
  assert.equal(row.status, 'paid'); assert.equal(emails.length, 1); assert.ok(emails[0].orderUrl.endsWith(token));
  assert.equal(alerts.at(-1).amountMinor, 99_900);
});
test('a payment that settles after the page closed still counts', async () => {
  const { token } = await buy(); const row = rows.at(-1); const r = remote.get(`aireel_${row.id}`);
  r.order_status = 'EXPIRED'; assert.equal((await orders.checkReelOrder(token)).status, 'expired');
  r.order_status = 'PAID'; assert.equal((await orders.checkReelOrder(token)).status, 'paid');
});
test('details can be changed for 30 days, then not', async () => {
  const { token } = await buy(); const row = rows.at(-1); remote.get(`aireel_${row.id}`).order_status = 'PAID';
  await orders.reconcileReelOrder(row.id);
  await orders.saveReelDetails(token, { ...mine(), city: 'Ajmer' }); assert.equal(row.details.city, 'Ajmer');
  await assert.rejects(orders.saveReelDetails(token, { ...mine(), first: '' }));
  row.paid_at = new Date(Date.now() - 31 * 86_400_000).toISOString();
  await assert.rejects(orders.saveReelDetails(token, mine()), /30 days/);
});
test('a checkout that never opened is closed, and repeated tries are limited', async () => {
  down = true; await assert.rejects(buy({ ipHash: 'same' }), /try again/); down = false;
  assert.equal(rows.at(-1).status, 'expired');
  for (let i = 0; i < 7; i++) await buy({ ipHash: 'same' });
  await assert.rejects(buy({ ipHash: 'same' }), /Too many/);
});
test('a wrong link finds nothing', async () => {
  assert.equal(await orders.checkReelOrder('x'), null); assert.equal(await orders.checkReelOrder('a'.repeat(32)), null);
});

(async () => {
  console.error = () => {};
  let failed = 0;
  for (const [name, run] of tests) try { await run(); console.log(`ok   ${name}`); } catch (err) { failed++; console.log(`FAIL ${name}\n     ${err.stack}`); }
  console.log(`${tests.length - failed}/${tests.length} passed`); process.exit(failed ? 1 : 0);
})();
