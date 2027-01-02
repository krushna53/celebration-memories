/* eslint-disable @typescript-eslint/no-require-imports */
// Paying for Event Mailer plans — run with: node --test tests/mailer-checkout.cjs (offline: Cashfree is a fake)
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { load, stubs, docs, db, reset } = require('./mailer-fakes.cjs');

const settings = { appId: 'app', secretKey: 'secret', environment: 'production' };
const notices = [];
const alerts = [];
stubs.set('services/cashfree-settings', { cashfreeSettings: async () => ({ ...settings }) });
stubs.set('lib/email', { sendMailerPlanNotification: async (n) => void notices.push(n), sendMailerPausedNotification: async () => {} });
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({ from: () => ({ select: () => ({ eq: (_, id) => ({ maybeSingle: async () => ({ data: { email: `${id}@host.example` } }) }) }) }) }) });
stubs.set('services/payment-alerts', { withPaymentAlert: async (alert, fulfil) => (alerts.push(alert), fulfil()) });
stubs.set('services/consultations', { CONSULTATION_ORDER_PREFIX: 'consult_', reconcileConsultation: async () => 'paid' });
stubs.set('services/ai-wedding-reels', { REEL_ORDER_PREFIX: 'aireel_', reconcileReelOrder: async () => 'paid' });
stubs.set('services/plan-orders', { reconcilePlanOrder: async () => 'paid' });
stubs.set('services/wedding-publication-orders', { weddingOrderPrefix: 'wedding_', reconcileWeddingPublication: async () => 'paid' });

// --- fake Cashfree ---
const cf = { orders: new Map(), down: false, created: 0 };
global.fetch = async (url, init = {}) => {
  const id = decodeURIComponent(String(url).split('/orders/')[1] ?? '');
  const reply = (status, body) => new Response(JSON.stringify(body), { status });
  if (cf.down) return reply(500, {});
  if (init.method === 'POST') {
    const b = JSON.parse(init.body);
    cf.created += 1;
    const o = { order_id: b.order_id, order_status: 'ACTIVE', order_amount: b.order_amount, order_currency: b.order_currency, payment_session_id: `s_${b.order_id}`, sent: b };
    cf.orders.set(o.order_id, o);
    return reply(200, o);
  }
  const o = cf.orders.get(id);
  if (!o) return reply(404, {});
  if (init.method === 'PATCH') {
    if (o.order_status !== 'ACTIVE') return reply(400, {});
    o.order_status = 'TERMINATED';
  }
  return reply(200, o);
};

const orders = load('services/mailer/plan-orders');
const usage = load('services/mailer/plan-usage');
const live = load('services/mailer/live-mailer');
const plans = load('lib/mailer/plans');
const webhook = load('app/api/webhooks/cashfree/route');

const realNow = Date.now;
const at = (iso) => { const t = Date.parse(iso); Date.now = () => t; };
beforeEach(() => { reset(); Date.now = realNow; cf.orders.clear(); cf.down = false; cf.created = 0; notices.length = 0; alerts.length = 0; settings.environment = 'production'; });

const start = (t, plan) => orders.startPlanCheckout(t, plan, '98765 43210', `${t}@host.example`);
const last = () => [...cf.orders.values()].at(-1);
const pay = (o = last()) => { o.order_status = 'PAID'; return o.order_id.slice('mailer_'.length); };
const planUntil = (t) => docs.get(`mailerTenants/${t}/billing/plan`)?.paidUntil?.slice(0, 10);

test('one month is paid for and starts once Cashfree confirms it', async () => {
  at('2026-12-27T06:00:00Z');
  const { sessionId } = await start('a', 'team');
  assert.equal(sessionId, last().payment_session_id);
  assert.equal(last().sent.order_amount, 399);
  assert.match(last().sent.order_meta.return_url, /\/admin\/mailer\?view=plan&order=/);
  const id = last().order_id.slice(7);
  assert.equal(await orders.checkPlanPayment('a', id), 'pending');
  assert.equal((await usage.planOf('a')).id, 'free');
  pay();
  assert.equal(await orders.checkPlanPayment('a', id), 'paid');
  assert.equal((await usage.planOf('a')).id, 'team');
  assert.equal(planUntil('a'), '2027-01-27');
  // Repeats (webhook + return page) don't add months or emails.
  await orders.reconcileMailerOrder(id);
  assert.equal(planUntil('a'), '2027-01-27');
  assert.equal(notices.length, 1);
  assert.deepEqual(alerts.map((a) => [a.reference, a.amountMinor, a.payer.email]), [[`mailer:${id}`, 39_900, 'a@host.example']]);
  const view = await live.runMailerMethod('a', 'planUsage', []);
  assert.deepEqual([view.plan, view.checkout, view.payments.length, view.payments[0].amountInr], ['team', true, 1, 399]);
});

test('a wrong amount, an unpaid order or another company never gets the plan', async () => {
  await start('a', 'business');
  const id = pay();
  await assert.rejects(orders.checkPlanPayment('b', id), /couldn't find/);
  last().order_amount = 1;
  await assert.rejects(orders.checkPlanPayment('a', id), /Couldn't check/);
  assert.equal((await usage.planOf('a')).id, 'free');
  last().order_amount = 699;
  last().order_status = 'EXPIRED';
  assert.equal(await orders.checkPlanPayment('a', id), 'expired');
  assert.equal((await usage.planOf('a')).id, 'free');
  for (const bad of ['free', 'gold', null, { id: 'team' }]) await assert.rejects(start('a', bad), /Pick a plan/);
  await assert.rejects(orders.startPlanCheckout('a', 'team', '123', null), /mobile number/);
});

test('the number the company types goes to Cashfree with the order', async () => {
  await start('a', 'team');
  assert.equal(last().sent.customer_details.customer_phone, '9876543210');
});

test('plan buttons: visitors choose, companies upgrade, add a month or switch', () => {
  const label = plans.planButtonLabel;
  assert.equal(label('team', null), 'Choose Team');
  assert.equal(label('team', 'free'), 'Upgrade to Team');
  assert.equal(label('business', 'free'), 'Upgrade to Business');
  assert.equal(label('business', 'team'), 'Upgrade to Business');
  assert.equal(label('team', 'team'), 'Add a month');
  assert.equal(label('team', 'business'), 'Switch to Team');
  assert.equal(label('free', 'team'), 'Start free');
});

test('the webhook gives the plan only with a valid signature', async () => {
  await start('a', 'team');
  pay();
  const body = JSON.stringify({ data: { order: { order_id: last().order_id } } });
  const call = (key) => webhook.POST(new Request('https://x.example', { method: 'POST', body, headers: { 'x-webhook-timestamp': '1', 'x-webhook-signature': createHmac('sha256', key).update(`1${body}`).digest('base64') } }));
  assert.equal((await call('wrong')).status, 401);
  assert.equal((await usage.planOf('a')).id, 'free');
  assert.equal((await call('secret')).status, 200);
  assert.equal((await usage.planOf('a')).id, 'team');
});

test('an unfinished checkout is picked up; choosing another plan closes it', async () => {
  const one = await start('a', 'team');
  assert.equal((await start('a', 'team')).sessionId, one.sessionId);
  assert.equal(cf.created, 1);
  await start('a', 'business');
  assert.deepEqual([...cf.orders.values()].map((o) => o.order_status), ['TERMINATED', 'ACTIVE']);
});

test('a payment that lands while choosing another plan is kept, not charged twice', async () => {
  await start('a', 'team');
  pay();
  await assert.rejects(start('a', 'business'), /just gone through/);
  assert.equal(cf.created, 1);
  assert.equal((await usage.planOf('a')).id, 'team');
});

test('two tabs cannot open two payments', async () => {
  const results = await Promise.allSettled([start('a', 'team'), start('a', 'business')]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(cf.created, 1);
});

test('when Cashfree is down nothing is stuck', async () => {
  cf.down = true;
  await assert.rejects(start('a', 'team'), /Couldn't open the payment page/);
  cf.down = false;
  await start('a', 'team');
  // Died between saving the order and reaching Cashfree.
  cf.orders.clear();
  const soon = Date.now();
  await assert.rejects(start('a', 'team'), /still being checked/);
  Date.now = () => soon + 3 * 60_000;
  await start('a', 'team');
  assert.equal(cf.orders.size, 1);
});

test('renewing adds to the end; switching converts the days left by price', async () => {
  at('2026-12-01T00:00:00Z');
  await start('a', 'business');
  await orders.reconcileMailerOrder(pay());
  at('2026-12-22T00:00:00Z'); // 10 days left
  await start('a', 'business');
  await orders.reconcileMailerOrder(pay());
  assert.equal(planUntil('a'), '2027-02-01');
  const record = { plan: 'business', paidUntil: '2027-01-01T00:00:00.000Z' };
  assert.equal(plans.paidUntilAfter(record, 'team', Date.now()).slice(0, 10), '2027-02-08'); // 22 Jan + 17.5 days
  assert.equal(plans.paidUntilAfter({ plan: 'team', paidUntil: record.paidUntil }, 'business', Date.now()).slice(0, 10), '2027-01-27'); // 22 Jan + 5.7
  assert.equal(plans.paidUntilAfter(null, 'team', Date.parse('2027-01-31T10:00:00Z')).slice(0, 10), '2027-02-28');
});

test('after the last day and 3 days of grace the company is on Free, everywhere', async () => {
  at('2026-12-01T00:00:00Z');
  await start('a', 'team');
  await orders.reconcileMailerOrder(pay());
  docs.set(`mailerTenants/a/usage/2027-01`, { emails: 60 });
  at('2027-01-03T12:00:00Z');
  assert.equal((await usage.reserveEmails('a', 1, { provider: 'shared' })).granted, 1);
  at('2027-01-04T12:00:00Z');
  assert.equal((await usage.planOf('a')).id, 'free');
  await assert.rejects(usage.reserveEmails('a', 1, { provider: 'shared' }), /Free plan includes 50/);
  const view = await live.runMailerMethod('a', 'planUsage', []);
  assert.deepEqual([view.plan, view.paidUntil, view.checkout], ['free', null, true]);
});

test('a plan set by hand has no end date and is not overwritten by a payment', async () => {
  await start('a', 'team');
  const id = pay();
  await usage.setPlan('a', 'business', 'owner');
  assert.equal(await orders.reconcileMailerOrder(id), 'review');
  assert.equal((await usage.planOf('a')).id, 'business');
  assert.equal((await orders.recentPlanPayments())[0].status, 'review');
  await assert.rejects(start('a', 'team'), /EveryMoment set your plan/);
  assert.equal((await live.runMailerMethod('a', 'planUsage', [])).checkout, false);
  await usage.setPlan('a', 'free', 'owner');
  await start('a', 'team');
});

test('companies are reminded once, 3 days before the end', async () => {
  at('2026-12-01T00:00:00Z');
  await start('a', 'team');
  await orders.reconcileMailerOrder(pay());
  await usage.setPlan('b', 'team', 'owner');
  notices.length = 0;
  assert.equal(await orders.remindEndingPlans(Date.parse('2026-12-28T00:00:00Z')), 0);
  const t = Date.parse('2026-12-29T06:00:00Z');
  assert.equal(await orders.remindEndingPlans(t), 1);
  assert.equal(await orders.remindEndingPlans(t), 0);
  assert.equal(notices[0].to, 'a@host.example');
  assert.match(notices[0].message, /ends on 1 January 2027/);
});

test('test mode never works on the real site', async () => {
  settings.environment = 'sandbox';
  const before = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    await assert.rejects(start('a', 'team'), /isn't available yet/);
    process.env.NODE_ENV = 'development';
    await start('a', 'team');
    const id = pay();
    process.env.NODE_ENV = 'production';
    settings.environment = 'production';
    await assert.rejects(orders.reconcileMailerOrder(id), /different Cashfree environment/);
  } finally {
    process.env.NODE_ENV = before;
  }
});

test('deleting a company keeps its payments without the phone number', async () => {
  await start('a', 'team');
  await orders.reconcileMailerOrder(pay());
  await start('a', 'team');
  await orders.forgetPayer('a');
  await db.recursiveDelete({ path: 'mailerTenants/a' });
  assert.equal(last().order_status, 'TERMINATED');
  const kept = [...docs].filter(([k]) => k.startsWith('mailerPlanOrders/')).map(([, v]) => v);
  assert.equal(kept.length, 2);
  assert.ok(kept.every((o) => o.phone === null));
  // A payment that still lands afterwards waits for the owner instead of bringing the company back.
  assert.equal(await orders.reconcileMailerOrder(pay()), 'review');
  assert.equal([...docs.keys()].some((k) => k.startsWith('mailerTenants/')), false);
});

test('Premium is off sale: no checkout is opened, but the owner can still set it by hand', async () => {
  await assert.rejects(start('a', 'premium'), /isn't on sale yet/);
  assert.equal(cf.created, 0);
  await start('a', 'team');
  await start('b', 'business');
  assert.equal(cf.created, 2);
  await usage.setPlan('c', 'premium', 'owner');
  assert.equal((await usage.planOf('c')).id, 'premium');
});

test('limit messages only suggest an upgrade when a bigger plan is on sale', () => {
  assert.match(plans.contactLimitMessage(plans.mailerPlan('team'), 250, 251), /upgrade your plan/);
  assert.match(plans.contactLimitMessage(plans.mailerPlan('business'), 500, 501), /or contact us/);
  assert.match(plans.emailLimitMessage(plans.mailerPlan('business'), 'shared', 3000, 1), /or contact us/);
});
