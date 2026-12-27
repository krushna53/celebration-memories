/* eslint-disable @typescript-eslint/no-require-imports */
// Automatic monthly payments for Event Mailer plans — run with: node --test tests/mailer-autopay.cjs (offline: Cashfree is a fake)
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { load, stubs, docs, reset } = require('./mailer-fakes.cjs');

const settings = { appId: 'app', secretKey: 'secret', environment: 'production' };
const notices = [];
const alerts = [];
stubs.set('services/cashfree-settings', { cashfreeSettings: async () => ({ ...settings }) });
stubs.set('lib/email', { sendMailerPlanNotification: async (n) => void notices.push(n), sendMailerPausedNotification: async () => {} });
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({ from: () => ({ select: () => ({ eq: (_, id) => ({ maybeSingle: async () => ({ data: { email: `${id}@host.example` } }) }) }) }) }) });
stubs.set('services/payment-alerts', { withPaymentAlert: async (alert, fulfil) => (alerts.push(alert), fulfil()) });
stubs.set('services/consultations', { CONSULTATION_ORDER_PREFIX: 'consult_', reconcileConsultation: async () => 'paid' });
stubs.set('services/plan-orders', { reconcilePlanOrder: async () => 'paid' });
stubs.set('services/wedding-publication-orders', { weddingOrderPrefix: 'wedding_', reconcileWeddingPublication: async () => 'paid' });

// --- fake Cashfree: subscriptions, and one-time orders ---
const cf = { subs: new Map(), orders: new Map(), down: false, noCancel: false, payments: 0 };
global.fetch = async (url, init = {}) => {
  const reply = (status, body) => new Response(JSON.stringify(body), { status });
  if (cf.down) return reply(500, {});
  const [, kind, rawId, action] = new URL(url).pathname.replace('/pg', '').split('/');
  const body = init.body ? JSON.parse(init.body) : null;
  if (kind === 'orders') {
    if (init.method === 'POST') cf.orders.set(body.order_id, { order_id: body.order_id, order_status: 'ACTIVE', order_amount: body.order_amount, order_currency: 'INR', payment_session_id: 's' });
    const o = cf.orders.get(rawId ?? body.order_id);
    return o ? reply(200, o) : reply(404, {});
  }
  if (!rawId) {
    const s = { subscription_id: body.subscription_id, subscription_status: 'INITIALIZED', subscription_session_id: `sub_s_${cf.subs.size}`, subscription_first_charge_time: body.subscription_first_charge_time, sent: body, payments: [] };
    cf.subs.set(s.subscription_id, s);
    return reply(200, s);
  }
  const s = cf.subs.get(rawId);
  if (!s) return reply(404, {});
  if (action === 'payments') return reply(200, s.payments);
  if (action === 'manage') {
    if (cf.noCancel) return reply(500, {});
    if (/CANCEL|EXPIRED/.test(s.subscription_status)) return reply(400, {});
    s.subscription_status = 'CANCELLED';
  }
  return reply(200, s);
};

const autopay = load('services/mailer/plan-autopay');
const orders = load('services/mailer/plan-orders');
const usage = load('services/mailer/plan-usage');
const live = load('services/mailer/live-mailer');
const rules = load('lib/mailer/autopay');
const webhook = load('app/api/webhooks/cashfree/route');
const back = load('app/api/mailer/autopay-return/route');

const realNow = Date.now;
const at = (iso) => { const t = Date.parse(iso); Date.now = () => t; };
beforeEach(() => {
  reset();
  at('2026-12-28T06:00:00Z');
  cf.subs.clear(); cf.orders.clear(); cf.down = false; cf.noCancel = false; cf.payments = 0;
  notices.length = 0; alerts.length = 0; settings.environment = 'production';
  process.env.MAILER_AUTOPAY = 'on';
});
test.after(() => { Date.now = realNow; });

const start = (t, plan, shown) => autopay.startAutopay(t, plan, '98765 43210', `${t}@host.example`, shown);
const last = () => [...cf.subs.values()].at(-1);
const idOf = (s = last()) => s.subscription_id.slice('mailerap_'.length);
const took = (s, type, amount, status = 'SUCCESS', reason) => s.payments.push({ cf_payment_id: `p${(cf.payments += 1)}`, payment_type: type, payment_status: status, payment_amount: amount, payment_initiated_date: new Date(Date.now()).toISOString(), failure_details: reason ? { failure_reason: reason } : null });
const approve = (s = last()) => { s.subscription_status = 'ACTIVE'; took(s, 'AUTH', s.sent.authorization_details.authorization_amount); return idOf(s); };
const planDoc = (t) => docs.get(`mailerTenants/${t}/billing/plan`);
const pointer = (t) => docs.get(`mailerTenants/${t}/billing/autopay`);
const turnOn = async (t, plan, shown) => { await start(t, plan, shown); const s = last(); assert.equal(await autopay.checkAutopay(t, approve(s)), 'on'); return s; };

test('the first month is paid while approving, then every month by itself', async () => {
  await start('a', 'team', 399);
  const { sent } = last();
  assert.deepEqual([sent.plan_details.plan_type, sent.plan_details.plan_amount, sent.plan_details.plan_max_amount, sent.plan_details.plan_interval_type], ['PERIODIC', 399, 399, 'MONTH']);
  assert.deepEqual(sent.authorization_details, { authorization_amount: 399, authorization_amount_refund: false, payment_methods: ['upi', 'card'] });
  assert.equal(sent.subscription_first_charge_time, '2027-01-27T10:00:00+05:30');
  assert.equal(await autopay.checkAutopay('a', idOf()), 'pending');
  assert.equal(planDoc('a'), undefined);

  const s = last();
  assert.equal(await autopay.checkAutopay('a', approve()), 'on');
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-01-28');
  await autopay.reconcileAutopay(idOf(s)); // webhook + return page
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-01-28');
  assert.equal(alerts.length, 1);
  assert.deepEqual(notices.map((n) => n.subject), ['Event Mailer payment received', 'Automatic payments are on']);

  at('2027-01-27T05:00:00Z');
  took(s, 'CHARGE', 399);
  await autopay.reconcileAutopay(idOf(s));
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-02-28');
  const view = await live.runMailerMethod('a', 'planUsage', []);
  assert.deepEqual([view.autopay.plan, view.autopay.amountInr, view.autopay.state, view.autopayReady, view.payments.length], ['team', 399, 'on', true, 2]);
});

test('a year of charges leaves no gap and gives no extra days', async () => {
  at('2027-01-31T06:00:00Z');
  const s = await turnOn('a', 'team', 399);
  const first = Date.parse(s.sent.subscription_first_charge_time);
  for (let i = 0; i < 12; i += 1) {
    const d = new Date(first);
    d.setUTCMonth(d.getUTCMonth() + i);
    assert.ok(Date.parse(planDoc('a').paidUntil) > d.getTime(), `month ${i}: charged before the paid days end`);
    Date.now = () => d.getTime();
    took(s, 'CHARGE', 399);
    await autopay.reconcileAutopay(idOf(s));
  }
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2028-02-28');
});

test('with paid days left only a refunded ₹1 is taken, and charges start when they end', async () => {
  docs.set('mailerTenants/a/billing/plan', { plan: 'team', paidUntil: '2027-01-20T06:00:00.000Z' });
  await assert.rejects(start('a', 'team', 399), /amount has changed/);
  const s = await turnOn('a', 'team', 1);
  assert.equal(s.sent.authorization_details.authorization_amount_refund, true);
  assert.equal(s.sent.subscription_first_charge_time, '2027-01-19T10:00:00+05:30');
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-01-20');
  assert.equal(alerts.length, 0);
  assert.deepEqual((await orders.planTransactions('a')).map((t) => [t.status, t.amountInr, t.kind]), [['check', 1, 'auto']]);
});

test('a first charge is never in the past, whatever is left', () => {
  const now = Date.parse('2027-01-24T20:00:00Z');
  for (let h = 0; h < 24 * 60; h += 5) {
    const terms = rules.autopayTerms({ plan: 'team', paidUntil: new Date(now + h * 3_600_000).toISOString() }, 'team', now);
    assert.ok(Date.parse(terms.firstChargeAt) - now > 48 * 3_600_000, `${h} hours left`);
  }
});

test('a wrong amount or another company never gets a month', async () => {
  await start('a', 'team', 399);
  const s = last();
  await assert.rejects(autopay.checkAutopay('b', idOf()), /couldn't find/);
  s.subscription_status = 'ACTIVE';
  took(s, 'AUTH', 1);
  await assert.rejects(autopay.checkAutopay('a', idOf()), /Couldn't check/);
  assert.equal(planDoc('a'), undefined);
});

test('a failed charge gives nothing, is told once, and a later success counts', async () => {
  const s = await turnOn('a', 'team', 399);
  notices.length = 0;
  at('2027-01-27T05:00:00Z');
  took(s, 'CHARGE', 399, 'FAILED', 'Insufficient funds');
  await autopay.reconcileAutopay(idOf(s));
  await autopay.reconcileAutopay(idOf(s));
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-01-28');
  assert.equal(notices.length, 1);
  assert.match(notices[0].subject, /didn't go through/);
  const failed = (await orders.planTransactions('a'))[0];
  assert.deepEqual([failed.status, failed.reason], ['failed', 'Insufficient funds']);
  assert.equal((await orders.planPayments('a')).length, 1);
  s.payments.at(-1).payment_status = 'SUCCESS';
  await autopay.reconcileAutopay(idOf(s));
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-02-28');
});

test('turning it off keeps the paid days, even when Cashfree is slow to confirm', async () => {
  const s = await turnOn('a', 'team', 399);
  cf.noCancel = true;
  assert.equal(await autopay.stopAutopay('a'), 'stopping');
  assert.equal(pointer('a'), undefined);
  // It must not come back on, and a charge that still happens is given.
  took(s, 'CHARGE', 399);
  await autopay.sweepAutopays();
  assert.equal(pointer('a'), undefined);
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-02-28');
  cf.noCancel = false;
  await autopay.sweepAutopays();
  assert.equal(s.subscription_status, 'CANCELLED');
  assert.equal(docs.get(`mailerAutopays/${idOf(s)}`).status, 'ended');
  assert.equal(await autopay.stopAutopay('a'), 'off');
  await start('a', 'team', 1);
});

test('cancelled or paused in the UPI app', async () => {
  const s = await turnOn('a', 'team', 399);
  notices.length = 0;
  s.subscription_status = 'CUSTOMER_PAUSED';
  await autopay.reconcileAutopay(idOf(s));
  assert.equal(pointer('a').state, 'paused');
  s.subscription_status = 'CUSTOMER_CANCELLED';
  await autopay.reconcileAutopay(idOf(s));
  await autopay.reconcileAutopay(idOf(s));
  assert.equal(pointer('a'), undefined);
  assert.deepEqual(notices.map((n) => n.subject), ['Automatic payments have stopped']);
});

test('switching plan replaces the old one only once the new one is approved', async () => {
  const team = await turnOn('a', 'team', 399);
  await assert.rejects(start('a', 'team', 1), /already on/);
  await assert.rejects(orders.startPlanCheckout('a', 'business', '9876543210', null), /on for another plan/);
  await orders.startPlanCheckout('a', 'team', '9876543210', null); // an extra month of the same plan is fine
  await start('a', 'business', 699);
  assert.equal(team.subscription_status, 'ACTIVE');
  await autopay.checkAutopay('a', approve());
  assert.equal(team.subscription_status, 'CANCELLED');
  assert.deepEqual([pointer('a').plan, planDoc('a').plan], ['business', 'business']);
});

test('an unfinished approval is picked up; another plan closes it', async () => {
  const one = await start('a', 'team', 399);
  assert.equal((await start('a', 'team', 399)).sessionId, one.sessionId);
  assert.equal(cf.subs.size, 1);
  await start('a', 'business', 699);
  assert.deepEqual([...cf.subs.values()].map((s) => s.subscription_status), ['CANCELLED', 'INITIALIZED']);
});

test('two tabs cannot open two, and a dead Cashfree leaves nothing stuck', async () => {
  const results = await Promise.allSettled([start('a', 'team', 399), start('a', 'team', 399)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  cf.down = true;
  await assert.rejects(start('b', 'team', 399), /Couldn't open the payment page/);
  cf.down = false;
  await start('b', 'team', 399);
});

test('a plan set by hand: no automatic payments, and an open one is cancelled', async () => {
  const s = await turnOn('a', 'team', 399);
  await usage.setPlan('a', 'business', 'owner');
  took(s, 'CHARGE', 399);
  await autopay.reconcileAutopay(idOf(s));
  assert.equal(s.subscription_status, 'CANCELLED');
  assert.equal(planDoc('a').plan, 'business');
  assert.equal((await orders.planTransactions('a')).filter((t) => t.status === 'review').length, 1);
  await assert.rejects(start('a', 'team', 399), /EveryMoment set your plan/);
});

test('deleting a company cancels it and forgets the phone number', async () => {
  const s = await turnOn('a', 'team', 399);
  cf.noCancel = true;
  await autopay.forgetAutopays('a');
  await orders.forgetPayer('a');
  for (const k of [...docs.keys()]) if (k.startsWith('mailerTenants/a')) docs.delete(k);
  took(s, 'CHARGE', 399);
  cf.noCancel = false;
  await autopay.sweepAutopays();
  assert.equal(s.subscription_status, 'CANCELLED');
  assert.equal([...docs.keys()].some((k) => k.startsWith('mailerTenants/')), false);
  assert.equal(docs.get(`mailerAutopays/${idOf(s)}`).phone, null);
  assert.equal((await orders.recentPlanPayments()).filter((p) => p.status === 'review').length, 1);
});

test('the job asks when a webhook never came, and closes approvals nobody finished', async () => {
  const s = await turnOn('a', 'team', 399);
  await start('b', 'team', 399);
  const left = last();
  assert.equal(await autopay.sweepAutopays(), 0);
  at('2027-01-27T12:00:00Z');
  took(s, 'CHARGE', 399);
  await autopay.sweepAutopays();
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-02-28');
  assert.equal(left.subscription_status, 'CANCELLED');
});

test('no "your plan ends" reminder while automatic payments are on', async () => {
  const s = await turnOn('a', 'team', 399);
  notices.length = 0;
  const soon = Date.parse('2027-01-26T06:00:00Z');
  assert.equal(await orders.remindEndingPlans(soon), 0);
  docs.set('mailerTenants/a/billing/plan', { plan: 'team', paidUntil: '2027-01-28T06:00:00.000Z' });
  s.subscription_status = 'ON_HOLD';
  await autopay.reconcileAutopay(idOf(s));
  assert.equal(await orders.remindEndingPlans(soon), 1);
});

test('the webhook works for both kinds of event, with a valid signature only', async () => {
  const send = (data, key = 'secret') => {
    const body = JSON.stringify({ data });
    return webhook.POST(new Request('https://x.example', { method: 'POST', body, headers: { 'x-webhook-timestamp': '1', 'x-webhook-signature': createHmac('sha256', key).update(`1${body}`).digest('base64') } }));
  };
  await start('a', 'team', 399);
  approve();
  const id = last().subscription_id;
  assert.equal((await send({ subscription_id: id }, 'wrong')).status, 401);
  assert.equal(planDoc('a'), undefined);
  assert.equal((await send({ subscription_id: id })).status, 200);
  assert.equal(planDoc('a').plan, 'team');
  last().subscription_status = 'CUSTOMER_CANCELLED';
  assert.equal((await send({ subscription_details: { subscription_id: id } })).status, 200);
  assert.equal(pointer('a'), undefined);
});

test('switched off: nothing new starts, existing ones go on', async () => {
  const s = await turnOn('a', 'team', 399);
  delete process.env.MAILER_AUTOPAY;
  await assert.rejects(start('b', 'team', 399), /aren't available yet/);
  took(s, 'CHARGE', 399);
  await autopay.reconcileAutopay(idOf(s));
  assert.equal(planDoc('a').paidUntil.slice(0, 10), '2027-02-28');
  const view = await live.runMailerMethod('a', 'planUsage', []);
  assert.deepEqual([view.autopayReady, view.autopay.plan], [false, 'team']);
});

test('coming back from Cashfree turns its form into a normal visit', async () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const res = await back.POST(new Request(`https://x.example/api/mailer/autopay-return?id=${id}`, { method: 'POST', body: 'cf_status=ACTIVE' }));
  assert.deepEqual([res.status, res.headers.get('location')], [303, `/admin/mailer?view=plan&autopay=${id}`]);
  const bad = await back.GET(new Request('https://x.example/api/mailer/autopay-return?id=//evil.example'));
  assert.equal(bad.headers.get('location'), '/admin/mailer?view=plan');
});

test('the history shows unfinished one-time payments, and the CSV is safe to open', async () => {
  await orders.startPlanCheckout('a', 'team', '9876543210', null);
  assert.equal((await orders.planTransactions('a'))[0].status, 'pending');
  [...cf.orders.values()][0].order_status = 'EXPIRED';
  at('2026-12-28T08:00:00Z');
  const rows = await orders.planTransactions('a');
  assert.equal(rows[0].status, 'unfinished');
  assert.deepEqual(await orders.planTransactions('b'), []);
  const csv = rules.transactionsCsv([{ ...rows[0], reason: '=HYPERLINK("x")' }]);
  assert.match(csv, /"2026-12-28","Team","One-time","399","Not completed","","'=HYPERLINK\(""x""\)"/);
});
