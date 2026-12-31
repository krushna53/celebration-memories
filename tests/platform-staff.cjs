/* eslint-disable @typescript-eslint/no-require-imports */
// Event and business admins (lib/platform-staff.ts, services/platform-staff.ts) — run with: node --test tests/platform-staff.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, console: { error() {} }, setTimeout, clearTimeout, require: (name) => {
    if (name === 'server-only') return {};
    if (!(name in mocks)) throw new Error(`Unexpected import: ${name}`);
    return mocks[name];
  } });
  return exports;
}
const plain = (value) => JSON.parse(JSON.stringify(value));
const rules = load('lib/platform-staff.ts');

/** The service with a signed-in admin, their staff areas, and (for adding) the account that has the email. */
function service({ admin = null, areas = [], areasError = null, existing = null, insertError = null } = {}) {
  const calls = { inserts: [], upserts: [], invites: [], deletedUsers: [] };
  const from = (table) => {
    const b = {
      select: () => b, eq: () => b, ilike: () => b,
      maybeSingle: async () => ({ data: existing, error: null }),
      insert: async (row) => { calls.inserts.push({ table, ...row }); return { error: insertError }; },
      upsert: async (rows) => { calls.upserts.push(...rows); return { error: null }; },
      then: (resolve) => resolve({ data: areas.map((area) => ({ area })), error: areasError }),
    };
    return b;
  };
  const exports = load('services/platform-staff.ts', {
    'next/navigation': { redirect: (path) => { throw new Error(`redirect:${path}`); } },
    '@/lib/platform-staff': rules,
    '@/lib/supabase/admin': { supabaseAdmin: () => ({ from, auth: { admin: { deleteUser: async (id) => { calls.deletedUsers.push(id); } } } }) },
    '@/lib/supabase/server': { supabaseServer: async () => ({}) },
    '@/services/admin-auth': { getCurrentAdmin: async () => admin },
    '@/services/admin-team': { inviteWithSupabaseEmail: async (email) => { calls.invites.push(email); return { user: { id: 'new' }, existingLogin: false }; } },
  });
  return { ...exports, calls };
}
const client = { id: 'c', role: 'client', memberships: [] };

test('each area opens only its own page', () => {
  assert.deepEqual(plain(rules.staffPaths(['event'])), ['/admin/event-accounts']);
  assert.deepEqual(plain(rules.staffPaths(['business'])), ['/admin/companies']);
  assert.deepEqual(plain(rules.staffPaths([])), []);
  assert.equal(rules.staffLabel(['business', 'event']), 'Event & Business admin');
  assert.equal(rules.staffLabel([]), null);
  for (const bad of ['owner', '', null, 'EVENT']) assert.equal(rules.isStaffArea(bad), false);
});

test('the owner lists name every type a login is, never "client"', () => {
  const types = (role, areas = [], business = false, event = false) => plain(rules.accountTypes({ role, areas, business, event }));
  assert.deepEqual(types('owner', [], true, true), ['Owner']);
  assert.deepEqual(types('client', [], true, true), ['Business account', 'Event host']);
  assert.deepEqual(types('client', ['business'], false, true), ['Business admin', 'Event host']);
  assert.deepEqual(types('client'), []);
  assert.deepEqual(types(null, [], true), ['Business account']);
});

test('company names: Company Profile first, else the organiser brand; a Firebase failure keeps the rest', async () => {
  const names = (docs, down = false) => load('services/company-names.ts', {
    '@/lib/mailer/company': load('lib/mailer/company.ts'),
    '@/lib/supabase/admin': { supabaseAdmin: () => ({ from: () => ({ select: () => ({ in: async () => ({ data: [{ user_id: 'a', display_name: 'Brand A' }, { user_id: 'b', display_name: 'Brand B' }], error: null }) }) }) }) },
    '@/services/mailer-firestore': {
      isSafeFirestoreId: () => true,
      mailerTenantDoc: (id) => ({ collection: () => ({ doc: () => id }) }),
      mailerFirestore: () => { if (down) throw new Error('down'); return { getAll: async (...ids) => ids.map((id) => ({ exists: id in docs, get: () => docs[id] })) }; },
    },
  }).companyNamesFor(['a', 'b', 'c', 'd']);
  const ok = await names({ a: JSON.stringify({ companyProfile: { name: 'Acme' }, contacts: [{ email: 'x@y.z' }] }), c: '{broken' });
  assert.deepEqual(plain([...ok.names]), [['a', 'Acme'], ['b', 'Brand B']]);
  assert.equal(ok.complete, true);
  const failed = await names({}, true);
  assert.deepEqual(plain([...failed.names]), [['a', 'Brand A'], ['b', 'Brand B']]);
  assert.equal(failed.complete, false);
});

test('the header label says what the login is: admin role first, then account type', () => {
  const label = (role, areas = [], isBusinessOwner = false) => rules.accountLabel({ role, areas, isBusinessOwner });
  assert.equal(label('owner', [], true), 'Owner · Full admin');
  assert.equal(label('client', ['business'], true), 'Business admin');
  assert.equal(label('client', ['event']), 'Event admin');
  assert.equal(label('client', [], true), 'Business account');
  assert.equal(label('client'), 'Event host');
  assert.equal(label('reviewer'), 'Reviewer');
});

test('the page guard lets in the owner and staff of that area, nobody else', async () => {
  assert.equal((await service({ admin: { id: 'o', role: 'owner', memberships: [] } }).requireStaffPage('business')).id, 'o');
  assert.equal((await service({ admin: client, areas: ['business'] }).requireStaffPage('business')).id, 'c');
  await assert.rejects(service({ admin: client, areas: ['event'] }).requireStaffPage('business'), /redirect:\/admin$/);
  await assert.rejects(service({ admin: client }).requireStaffPage('event'), /redirect:\/admin$/);
  await assert.rejects(service().requireStaffPage('event'), /redirect:\/login/);
  await assert.rejects(service({ admin: client, areas: ['event'], areasError: { message: 'down' } }).requireStaffPage('event'), /redirect:\/admin$/);
});

test('only staff without an event of their own start on the account list', async () => {
  assert.equal(await service({ areas: ['business'] }).staffHomeFor(client), '/admin/companies');
  assert.equal(await service({ areas: ['business'] }).staffHomeFor({ ...client, memberships: [{ eventId: 'e', role: 'client' }] }), null);
  assert.equal(await service().staffHomeFor(client), null);
});

const input = { name: 'Asha', email: 'asha@example.com', areas: ['event', 'business'], grantedBy: 'o' };
test('a new person is invited and gets no event; an existing login is only given the role', async () => {
  const fresh = service();
  assert.equal((await fresh.addPlatformStaff(input)).invited, true);
  assert.equal(fresh.calls.inserts[0].role, 'client');
  assert.equal(fresh.calls.inserts[0].event_id, null);
  assert.deepEqual(fresh.calls.upserts.map((r) => [r.admin_id, r.area]), [['new', 'event'], ['new', 'business']]);

  const known = service({ existing: { id: 'x', role: 'client' } });
  assert.equal((await known.addPlatformStaff(input)).invited, false);
  assert.equal(known.calls.invites.length + known.calls.inserts.length, 0);
  assert.equal(known.calls.upserts[0].admin_id, 'x');
});

test('an owner is refused, and a failed login leaves no half-made account', async () => {
  const owner = service({ existing: { id: 'o', role: 'owner' } });
  await assert.rejects(owner.addPlatformStaff(input), /platform owner/);
  assert.equal(owner.calls.upserts.length, 0);
  const broken = service({ insertError: { message: 'x' } });
  await assert.rejects(broken.addPlatformStaff(input), /dashboard login/);
  assert.deepEqual(broken.calls.deletedUsers, ['new']);
});

test('only the platform owner can add or remove admins', async () => {
  const touched = [];
  const actions = load('features/admin/platform-staff/actions.ts', {
    'next/cache': { revalidatePath() {} },
    zod: require('zod'),
    '@/lib/platform-staff': rules,
    '@/services/admin-auth': { requireOwner: async () => { throw new Error('This action is restricted to the site owner.'); } },
    '@/services/platform-staff': { addPlatformStaff: async () => touched.push('add'), removePlatformStaff: async () => touched.push('remove') },
  });
  assert.equal((await actions.addPlatformStaffAction(input)).success, false);
  assert.equal((await actions.removePlatformStaffAction('00000000-0000-4000-8000-000000000001', 'event')).success, false);
  assert.deepEqual(touched, []);
});
