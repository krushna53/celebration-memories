/* eslint-disable @typescript-eslint/no-require-imports */
// The owner's People page and who has the Event Mailer — run with: node --test tests/people.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, stubs } = require('./mailer-fakes.cjs');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const ID = '00000000-0000-4000-8000-000000000001';

/** One account, as the database has it, and every write made to it. */
let db;
const reset = (o = {}) => { db = { admin: null, vendor: null, user: { id: ID, email: 'asha@example.com', user_metadata: { name: 'Asha' } }, writes: [], ...o }; };
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({
  from: (table) => {
    const b = {
      select: () => b, eq: () => b,
      maybeSingle: async () => ({ data: table === 'admins' ? db.admin : db.vendor, error: null }),
      insert: async (row) => { db.writes.push(['insert', table, row]); return { error: null }; },
      upsert: async (row) => { db.writes.push(['upsert', table, row]); return { error: null }; },
    };
    return b;
  },
  rpc: async (name, args) => { db.writes.push(['rpc', name, args]); return { error: null }; },
  auth: { admin: {
    getUserById: async () => ({ data: { user: db.user }, error: null }),
    updateUserById: async (id, patch) => { db.writes.push(['user', id, patch.user_metadata]); return { error: null }; },
  } },
}) });
stubs.set('services/login-activity', {});
stubs.set('services/platform-staff', { removePlatformStaff: async (id, area) => { db.writes.push(['unstaff', id, area]); } });
let signedIn = { id: 'boss', role: 'owner' };
stubs.set('services/admin-auth', {
  getCurrentAdmin: async () => signedIn,
  requireOwner: async () => { if (signedIn?.role !== 'owner') throw new Error('This action is restricted to the site owner.'); return signedIn; },
});
stubs.set('next/cache', {});
const people = load('services/people');
const { canUseMailer, MAILER_NOT_ALLOWED } = load('lib/mailer/access');

test('the Mailer: the owner and business accounts, nobody else, and losing the role closes it at once', async () => {
  for (const role of ['organizer', 'session_organizer', 'reviewer', '', null, undefined]) assert.equal(canUseMailer(role, 'business_owner'), false, String(role));
  assert.equal(canUseMailer('client', null), false);
  assert.equal(canUseMailer('client', 'event_owner'), false);
  assert.equal(canUseMailer('client', 'business_owner'), true);
  assert.equal(canUseMailer('owner', null), true);

  stubs.set('services/legal-acceptance', {});
  const { SIGNUP_ACCEPTANCE } = load('lib/legal');
  const gate = load('services/mailer/terms-gate');
  const { mailerTenantAllowed } = load('services/mailer/access');
  const as = (signup_role) => reset({ admin: { id: ID, role: 'client' }, user: { id: ID, user_metadata: { ...SIGNUP_ACCEPTANCE, signup_role }, app_metadata: {}, created_at: '2026-12-31T00:00:00Z' } });
  signedIn = { id: ID, role: 'client' };
  as('business_owner');
  const own = await gate.mailerAccount();
  assert.equal(own.ok && own.admin.id, ID);
  assert.equal(await mailerTenantAllowed(ID), true);
  for (const other of [null, 'event_owner']) {
    as(other);
    assert.deepEqual(await gate.mailerAccount(), { ok: false, error: MAILER_NOT_ALLOWED });
    assert.equal(await mailerTenantAllowed(ID), false);
  }
  reset();
  assert.equal(await mailerTenantAllowed(ID), false);
  signedIn = { id: 'boss', role: 'owner' };
  assert.equal((await gate.mailerAccount()).ok, true);
});

test('every way into the Mailer checks the rule, and only companies have it in their menu', () => {
  for (const p of ['app/admin/(dashboard)/mailer/page.tsx', 'app/admin/(dashboard)/mailer/email-settings/page.tsx', 'app/api/mcp/route.ts', 'app/api/mailer/social/connect/[provider]/route.ts',
    'app/api/mailer/social/callback/[provider]/route.ts', 'services/mailer/mcp-consent.ts', 'features/platform/mailer-plan-actions.ts']) {
    assert.match(read(p), /await mailerAllowed\((admin|data)\)/, p);
  }
  const roles = load('lib/admin-roles');
  for (const role of ['client', 'organizer', 'session_organizer', 'reviewer']) assert.equal(roles.isPathAllowedForRole('/admin/mailer', role), false, role);
  // A company with no event is sent here from /admin, so it must be a page it can open.
  assert.equal(roles.BUSINESS_OWNER_NAV_PATHS.includes(load('lib/signup-role').BUSINESS_HOME_PATH), true);
});

test('the roles shown for a login', () => {
  const { personRoles } = load('lib/people');
  const none = { isOwner: false, hostsEvents: false, isCompany: false, isVendor: false, vendorRemoved: false, staffAreas: [] };
  assert.deepEqual(personRoles(none), []);
  assert.deepEqual(personRoles({ ...none, isOwner: true, isCompany: true }), ['owner']);
  assert.deepEqual(personRoles({ ...none, isVendor: true }), ['vendor']);
  assert.deepEqual(personRoles({ ...none, isVendor: true, vendorRemoved: true }), ['vendor_removed']);
  assert.deepEqual(personRoles({ ...none, staffAreas: ['business'], hostsEvents: true }), ['business_admin', 'event_host']);
  // Helpers on an event (the host's to manage) and form owners aren't in the owner's role list.
  for (const role of ['organizer', 'session_organizer', 'reviewer', 'forms']) assert.equal(role in load('lib/people').ROLE_LABELS, false, role);
});

test('company: gets a dashboard login with no event; taking it away keeps the rest of the account', async () => {
  reset();
  await people.setPersonRole(ID, 'company', true, 'boss');
  assert.deepEqual(db.writes[0], ['insert', 'admins', { id: ID, email: 'asha@example.com', name: 'Asha', role: 'client', event_id: null }]);
  assert.deepEqual(db.writes[1], ['user', ID, { name: 'Asha', signup_role: 'business_owner' }]);
  reset({ admin: { id: ID, role: 'client' } });
  await people.setPersonRole(ID, 'company', false, 'boss');
  assert.deepEqual(db.writes, [['user', ID, { name: 'Asha', signup_role: null }]]);
});

test('vendor: added without any dashboard or event access, removed and restored without deleting', async () => {
  reset();
  await people.setPersonRole(ID, 'vendor', true, 'boss');
  assert.deepEqual(db.writes, [['insert', 'business_accounts', { id: ID, email: 'asha@example.com', name: 'Asha' }]]);
  for (const on of [false, true]) {
    reset({ vendor: { id: ID } });
    await people.setPersonRole(ID, 'vendor', on, 'boss');
    assert.deepEqual(db.writes, [['rpc', 'set_vendor_removed', { p_account: ID, p_removed: !on }]]);
  }
});

test('event and business admin', async () => {
  reset({ admin: { id: ID, role: 'client' } });
  await people.setPersonRole(ID, 'event_admin', true, 'boss');
  await people.setPersonRole(ID, 'business_admin', false, 'boss');
  assert.deepEqual(db.writes, [['upsert', 'platform_staff', { admin_id: ID, area: 'event', granted_by: 'boss' }], ['unstaff', ID, 'business']]);
});

test('an owner can\'t be changed, and only the owner can change anyone', async () => {
  for (const role of ['company', 'vendor', 'event_admin', 'business_admin']) {
    reset({ admin: { id: ID, role: 'owner' } });
    await assert.rejects(people.setPersonRole(ID, role, true, 'boss'), /owner/);
    assert.deepEqual(db.writes, []);
  }
  const Module = require('node:module');
  const original = Module._load;
  Module._load = function (name, ...rest) { return name === 'next/cache' ? { revalidatePath() {} } : original.call(this, name, ...rest); };
  const { setPersonRoleAction } = load('features/admin/people/actions');
  Module._load = original;
  reset();
  signedIn = { id: 'x', role: 'client' };
  assert.equal((await setPersonRoleAction(ID, 'company', true)).success, false);
  signedIn = { id: 'boss', role: 'owner' };
  for (const bad of ['owner', 'client', 'reviewer', '']) assert.equal((await setPersonRoleAction(ID, bad, true)).success, false, bad);
  assert.equal((await setPersonRoleAction('not-an-id', 'company', true)).success, false);
  assert.deepEqual(db.writes, []);
  assert.equal((await setPersonRoleAction(ID, 'company', true)).success, true);
});
