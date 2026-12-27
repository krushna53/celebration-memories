/* eslint-disable @typescript-eslint/no-require-imports */
// Cookie consent and saved terms acceptance — run with: node --test tests/legal.cjs
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { load, stubs } = require('./mailer-fakes.cjs');

const db = { updates: [], fail: false, user: null };
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({ auth: { admin: { updateUserById: async (id, patch) => (db.fail ? { error: { message: 'down' } } : (db.updates.push([id, patch]), { error: null })) } } }) });
stubs.set('lib/supabase/server', { supabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: db.user } }) } }) });
const legal = load('lib/legal');
const cookies = load('lib/cookie-consent');
const { saveLegalAcceptance } = load('services/legal-acceptance');
const { acceptTermsAction } = load('features/legal/actions');
beforeEach(() => { db.updates.length = 0; db.fail = false; db.user = null; });

const V = legal.LEGAL_VERSION;
const person = (o = {}) => ({ id: 'u1', created_at: '2026-12-27T10:00:00Z', app_metadata: { provider: 'email' }, user_metadata: {}, ...o });
const saved = () => db.updates[0][1].app_metadata.legal_acceptances;

test('email sign-up: the ticked box is copied where the person cannot change it, dated at sign-up', async () => {
  const user = person({ user_metadata: { ...legal.SIGNUP_ACCEPTANCE } });
  assert.equal(legal.hasAcceptedLatest(user), true);
  assert.equal(await saveLegalAcceptance(user, null), true);
  assert.deepEqual(saved(), [{ version: V, at: '2026-12-27T10:00:00Z', via: 'email-signup' }]);
});

test('Google sign-up is recorded; a plain sign-in records nothing', async () => {
  await saveLegalAcceptance(person(), null);
  assert.equal(db.updates.length, 0);
  await saveLegalAcceptance(person(), 'google-signup');
  assert.deepEqual([saved()[0].version, saved()[0].via], [V, 'google-signup']);
});

test('agreeing again keeps the first date, and a new version is added to the old ones', async () => {
  const same = person({ app_metadata: { legal_acceptances: [{ version: V, at: '2026-12-28T00:00:00Z', via: 'mailer' }] } });
  await saveLegalAcceptance(same, 'mailer');
  assert.equal(db.updates.length, 0);
  const old = person({ app_metadata: { legal_acceptances: [{ version: '2025-01-01', at: '2025-01-01T00:00:00Z', via: 'mailer' }] } });
  assert.equal(legal.hasAcceptedLatest(old), false);
  await saveLegalAcceptance(old, 'mailer');
  assert.deepEqual(saved().map((a) => a.version), ['2025-01-01', V]);
});

test('the Event Mailer question: only the current version, only when signed in, and failures are reported', async () => {
  db.user = person();
  assert.equal((await acceptTermsAction('2020-01-01')).success, false);
  assert.equal((await acceptTermsAction(V)).success, true);
  db.fail = true;
  assert.match((await acceptTermsAction(V)).error, /Couldn't save/);
  db.user = null;
  assert.match((await acceptTermsAction(V)).error, /sign in/);
});

test('junk in the account data never counts as agreeing', () => {
  for (const bad of [true, '', 'yes', 1, null]) assert.equal(legal.hasAcceptedLatest(person({ user_metadata: { terms_version: bad } })), false);
  assert.equal(legal.hasAcceptedLatest(person({ app_metadata: { legal_acceptances: 'x' } })), false);
  assert.equal(legal.hasAcceptedLatest(null), false);
});

test('cookie answers: remembered for six months, and anything unclear means ask', () => {
  const now = Date.parse('2026-12-27T00:00:00Z');
  const yes = cookies.serializeCookieChoice('accepted', now);
  assert.equal(cookies.parseCookieChoice(yes, now + 86_400_000), 'accepted');
  assert.equal(cookies.parseCookieChoice(cookies.serializeCookieChoice('declined', now), now), 'declined');
  assert.equal(cookies.parseCookieChoice(yes, now + 200 * 86_400_000), null);
  for (const bad of [null, '', '{', '"accepted"', '{"choice":"accepted"}', '{"choice":"maybe","at":"2026-12-27"}']) assert.equal(cookies.parseCookieChoice(bad, now), null, String(bad));
});

test('dashboards and the big screen are never recorded', () => {
  for (const p of ['/admin', '/admin/mailer', '/mailer/unsubscribe', '/business/dashboard', '/events/x/display']) assert.equal(cookies.isNeverRecorded(p), true, p);
  for (const p of ['/', '/pricing', '/events/x', '/administrator', '/business/signup']) assert.equal(cookies.isNeverRecorded(p), false, p);
});
