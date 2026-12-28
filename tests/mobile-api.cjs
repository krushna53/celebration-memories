/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, mocks = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports, Date, Number, Error, Request, console, require: (n) => n === 'server-only' ? {} : mocks[n] ?? (() => { throw new Error(n); })() });
  return exports;
}
const json = (v) => JSON.parse(JSON.stringify(v));
const next = { NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) } };
const session = load('lib/mobile-session.ts');
const links = load('lib/app-links.ts');
// The real access rule, not a copy of it.
const { adminForEvent } = load('services/admin-auth.ts', {
  '@/services/event-access': {}, '@/lib/supabase/server': {}, '@/lib/supabase/admin': {}, '@/services/session-organizers': {},
  '@/lib/admin-active-event': {}, '@/services/events': {}, '@/lib/event-segment': {}, '@/lib/admin-roles': {},
});

const owner = { role: 'owner', eventId: null, memberships: [], ownedEventIds: ['mine'] };
const member = (role) => ({ role, eventId: 'mine', memberships: [{ eventId: 'mine', role }], ownedEventIds: [] });
const events = ['mine', 'customer'].map((id) => ({ id, slug: id, honoreeName: 'H', eventTitle: 'T', category: 'birthday', visibility: 'public', createdAt: 'x', ownerUserId: 'secret' }));
const mocks = (admin) => ({
  'next/server': next,
  '@/services/admin-auth': { adminForEvent },
  '@/services/admin-mobile-auth': { requireMobileAdmin: async () => { if (!admin) throw new Error('expired'); return admin; } },
  '@/services/events': { listAllActiveEvents: async () => events, getEventById: async (id) => ({ id }) },
  '@/services/admin-stats': { getDashboardStats: async () => ({}) },
});
const req = new Request('https://x.test');
const openEvent = (admin, eventId) => load('app/api/mobile/admin/event/[eventId]/overview/route.ts', mocks(admin)).GET(req, { params: Promise.resolve({ eventId }) });

test('the owner lists and opens only events that account owns', async () => {
  const res = await load('app/api/mobile/admin/overview/route.ts', mocks(owner)).GET(req);
  assert.deepEqual(json(res.body.events).map((e) => e.id), ['mine']);
  assert.equal(res.body.events[0].eventTitle, 'T');
  assert.equal('ownerUserId' in res.body.events[0], false);
  assert.equal((await openEvent(owner, 'mine')).status, 200);
  assert.equal((await openEvent(owner, 'customer')).status, 403);
});

test('hosts open their own event only; narrower roles and expired sign-ins are refused', async () => {
  assert.equal((await openEvent(member('client'), 'mine')).status, 200);
  assert.equal((await openEvent(member('client'), 'customer')).status, 403);
  for (const role of ['organizer', 'reviewer', 'session_organizer']) assert.equal((await openEvent(member(role), 'mine')).status, 403);
  assert.equal((await openEvent(null, 'mine')).status, 401);
});

test('app sign-ins lapse after 90 idle days, and a missing date counts as expired', () => {
  const now = Date.parse('2026-12-27T00:00:00Z');
  const ago = (d) => new Date(now - d * 86400000).toISOString();
  assert.equal(session.isMobileSessionExpired(ago(89), now), false);
  assert.equal(session.isMobileSessionExpired(ago(91), now), true);
  assert.equal(session.isMobileSessionExpired(null, now), true);
  assert.equal(session.isMobileSessionExpired('nonsense', now), true);
});

for (const [file, fn, table, row] of [
  ['services/admin-mobile-auth.ts', 'getAdminByMobileSessionToken', 'admin_mobile_sessions', { admins: { id: 'a', role: 'owner', event_id: null } }],
  ['services/business-mobile-auth.ts', 'getBusinessAccountByMobileSessionToken', 'business_mobile_sessions', { business_accounts: { id: 'b' } }],
]) {
  test(`${table}: an idle session is refused and deleted, a live one works`, async () => {
    for (const [days, ok] of [[1, true], [120, false]]) {
      const calls = [];
      const q = { select: () => q, eq: () => q, order: async () => ({ data: [] }), delete: () => { calls.push('delete'); return q; }, update: () => { calls.push('update'); return q; },
        then: (r) => r({ error: null }), maybeSingle: async () => ({ data: { ...row, last_used_at: new Date(Date.now() - days * 86400000).toISOString() } }) };
      const api = load(file, { 'node:crypto': {}, '@/lib/supabase/admin': { supabaseAdmin: () => ({ from: () => q }) }, '@/services/abuse-guard': {}, '@/lib/tokens': {},
        '@/lib/mobile-session': session, '@/services/admin-auth': { listOwnedEventIds: async () => [] }, '@/services/business-auth': {} });
      assert.equal(!!(await api[fn]('t')), ok);
      assert.deepEqual(calls, [ok ? 'update' : 'delete']);
    }
  });
}

test('app RSVPs go through the website action, custom answers included', async () => {
  let sent;
  const route = (result) => load('app/api/mobile/rsvp/route.ts', {
    'next/server': next, '@/services/tracking': { logRsvpStarted: async () => {} },
    '@/services/invitees': { getInviteeByToken: async (t) => t === 'good' ? { event: { id: 'e' } } : null },
    '@/features/rsvp/actions': { submitRsvpAction: async (...args) => { sent = json(args); return result; } },
  });
  const post = (r, body) => r.POST(new Request('https://x.test', { method: 'POST', body: JSON.stringify(body) }));
  assert.equal((await post(route({ success: true }), { token: 'good', name: 'A', answers: { q: 'yes' } })).status, 200);
  assert.deepEqual(sent, ['good', { name: 'A', answers: { q: 'yes' } }]);
  assert.equal((await post(route({ success: false, error: 'no' }), { token: 'good' })).status, 422);
  assert.equal((await post(route({ success: true }), { token: 'bad' })).status, 404);
});

test('link files stay off until real store values exist, and cover invitations only', () => {
  assert.equal(links.androidAssetLinks(undefined), null);
  assert.equal(links.androidAssetLinks('AA:BB'), null);
  const fp = Array(32).fill('ab').join(':');
  assert.equal(links.androidAssetLinks(fp)[0].target.sha256_cert_fingerprints[0], fp.toUpperCase());
  assert.equal(links.appleAppSiteAssociation('nope'), null);
  const apple = json(links.appleAppSiteAssociation('ABCDE12345'));
  assert.deepEqual(apple.applinks.details, [{ appIDs: ['ABCDE12345.me.everymoment.app'], components: [{ '/': '/invite/*' }] }]);
});
