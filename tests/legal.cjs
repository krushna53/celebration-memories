/* eslint-disable @typescript-eslint/no-require-imports */
// Cookie consent and saved terms acceptance — run with: node --test tests/legal.cjs
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { load, stubs, cache } = require('./mailer-fakes.cjs');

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

// --- everything that uses the Event Mailer asks first -----------------------
const fs = require('node:fs');
const path = require('node:path');
let admin = null, users = {}, down = false;
stubs.set('services/admin-auth', { getCurrentAdmin: async () => admin });
const rows = { client1: { id: 'client1', role: 'client' }, boss: { id: 'boss', role: 'owner' }, guest: { id: 'guest', role: 'organizer' } };
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({
  auth: { admin: {
    getUserById: async (id) => (down ? { data: { user: null }, error: { message: 'down' } } : { data: { user: users[id] ?? null }, error: null }),
    updateUserById: async (id, patch) => (db.updates.push([id, patch]), { error: null }),
  } },
  from: () => ({ select: () => ({ eq: (_, id) => ({ maybeSingle: async () => ({ data: rows[id] ?? null, error: null }) }), ilike: () => ({ maybeSingle: async () => ({ data: rows.client1, error: null }) }) }) }),
}) });
// A fresh copy each time, because a yes is remembered.
const fresh = (rel) => { const src = path.join(__dirname, '..', `${rel}.ts`); cache.delete(src); return load(rel); };
const company = (o) => person({ user_metadata: { signup_role: 'business_owner' }, ...o });
const agreedUser = (id) => company({ id, app_metadata: { legal_acceptances: [{ version: V, at: '2026-12-28T00:00:00Z', via: 'mailer' }] } });

test('the gate: a company must agree, the platform owner needn\'t, and a failed check never lets anyone in', async () => {
  const gate = fresh('services/mailer/terms-gate');
  admin = { id: 'client1', role: 'client' };
  users = { client1: company({ id: 'client1' }) };
  assert.deepEqual(await gate.mailerAccount(), { ok: false, error: gate.AGREE_FIRST });
  down = true;
  assert.match((await gate.mailerAccount()).error, /Couldn't check/);
  down = false;
  users.client1 = agreedUser('client1');
  assert.equal((await gate.mailerAccount()).ok, true);
  admin = { id: 'boss', role: 'owner' };
  assert.equal((await gate.mailerAccount()).ok, true);
  admin = { id: 'guest', role: 'organizer' };
  assert.equal((await gate.mailerAccount()).ok, false);
  admin = null;
  assert.match((await gate.mailerAccount()).error, /sign in/);
});

test('no Mailer server action looks up the account without the gate', () => {
  const dir = path.join(__dirname, '../features/mailer');
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(dir, f));
  const actions = files.filter((f) => /^"use server"/.test(fs.readFileSync(f, 'utf8')));
  assert.ok(actions.length >= 5);
  for (const f of actions) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /getCurrentAdmin/, f);
    assert.match(src, /mailerAccount\(\)/, f);
  }
});

test('Claude connector: tools can be listed, but using one needs agreement', async () => {
  process.env.MAILER_MCP_TOKEN = 'x'.repeat(40);
  process.env.MAILER_MCP_ADMIN_EMAIL = 'a@b.example';
  process.env.NEXT_PUBLIC_MAILER_MODE = 'live';
  stubs.set('services/mailer-email-config/backend', { configuredBackendName: () => 'firestore' });
  stubs.set('services/mailer/live-call', { appOrigin: async () => 'https://everymoment.example' });
  for (const s of ['services/mailer/live-mailer', 'services/mailer/social-accounts', 'services/chatgpt-app-auth', 'services/mailer-email-config/store', 'services/mailer-email-config/transport']) stubs.set(s, { EmailConfigError: class extends Error {}, EmailDeliveryError: class extends Error {} });
  stubs.set('services/mailer/social-posts', { listSocialPosts: async () => [] });
  users = { client1: company({ id: 'client1' }) };
  fresh('services/mailer/terms-gate');
  const { POST } = fresh('app/api/mcp/route');
  const call = async (body) => (await POST(new Request('https://everymoment.example/api/mcp', { method: 'POST', headers: { authorization: `Bearer ${process.env.MAILER_MCP_TOKEN}` }, body: JSON.stringify(body) }))).json();
  const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  const name = (await call(list)).result.tools.find((t) => t.name === 'list_upcoming_occasions').name;
  const use = { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: {} } };
  const refused = await call(use);
  assert.equal(refused.result.isError, true);
  assert.match(refused.result.content[0].text, /agree to the terms.*everymoment\.example\/admin\/mailer/);
  const both = await call([list, use]);
  assert.deepEqual([Boolean(both[0].result.tools), both[1].result.isError], [true, true]);
  users.client1 = agreedUser('client1');
  assert.notEqual((await call(use)).result.isError, true);
});

test('Google sign-in from the login page asks once; other sign-ins aren\'t interrupted', async () => {
  let user = person();
  stubs.set('lib/supabase/server', { supabaseServer: async () => ({ auth: { exchangeCodeForSession: async () => ({ data: { user }, error: null }) } }) });
  stubs.set('services/custom-forms', {});
  stubs.set('services/signup-role', { rememberSignupRole: async () => null });
  const { GET } = fresh('app/auth/callback/route');
  const go = async (q) => { const to = new URL((await GET(new Request(`https://x.example/auth/callback?code=c&next=%2Flogin${q}`))).headers.get('location')); return to.pathname + to.search; };
  assert.equal(await go('&ask_terms=1'), '/accept-terms?next=%2Flogin');
  assert.equal(await go(''), '/login');
  assert.equal(await go(`&ask_terms=1&terms=${V}`), '/login');
  user = agreedUser('u1');
  assert.equal(await go('&ask_terms=1'), '/login');
});
