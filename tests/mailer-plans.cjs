/* eslint-disable @typescript-eslint/no-require-imports */
// Event Mailer plans: lib/mailer/plans.ts (pure) and services/mailer/subscription.ts
// (limits, trial start, owner exemption) against a tiny fake Supabase client.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..');

function makeLoader(stubs = {}) {
  const cache = new Map();
  function load(rel) {
    if (stubs[rel]) return stubs[rel];
    let file = null;
    for (const c of [`${rel}.ts`, `${rel}.tsx`, rel]) {
      const f = path.join(root, c);
      if (fs.existsSync(f) && fs.statSync(f).isFile()) file = f;
    }
    if (!file) throw new Error(`Cannot resolve ${rel}`);
    if (cache.has(file)) return cache.get(file).exports;
    const m = new Module(file);
    m.filename = file;
    m.paths = Module._nodeModulePaths(path.dirname(file));
    cache.set(file, m);
    const req = m.require.bind(m);
    m.require = (n) => (n === 'server-only' ? {} : n.startsWith('@/') ? load(n.slice(2)) : req(n));
    m._compile(
      ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
        fileName: file,
      }).outputText,
      file,
    );
    return m.exports;
  }
  return load;
}

const DAY = 86_400_000;

/** A minimal stand-in for the supabase-js query builder over in-memory tables. */
function fakeSupabase(tables, { missing = false } = {}) {
  const rpcCalls = [];
  function from(name) {
    const filters = [];
    let op = 'select';
    let payload = null;
    const q = {
      select() { return q; },
      eq(col, val) { filters.push((r) => r[col] === val); return q; },
      gt() { return q; },
      lte() { return q; },
      limit() { return q; },
      upsert(row) { op = 'upsert'; payload = row; return q; },
      update(row) { op = 'update'; payload = row; return q; },
      insert(row) { op = 'insert'; payload = row; return q; },
      async maybeSingle() {
        if (missing && name.startsWith('mailer_')) return { data: null, error: { code: 'PGRST205' } };
        const rows = (tables[name] ??= []);
        if (op === 'upsert') {
          if (!rows.some((r) => r.user_id === payload.user_id)) rows.push({ ...payload });
          return { data: rows.find((r) => r.user_id === payload.user_id), error: null };
        }
        return { data: rows.find((r) => filters.every((f) => f(r))) ?? null, error: null };
      },
    };
    return q;
  }
  return {
    client: { from, rpc: async (fn, args) => (rpcCalls.push({ fn, args }), { data: null, error: null }) },
    rpcCalls,
  };
}

function loadService(tables, opts) {
  const fake = fakeSupabase(tables, opts);
  const load = makeLoader({
    'lib/supabase/admin': { supabaseAdmin: () => fake.client },
    'services/cashfree-settings': { cashfreeSettings: async () => ({ appId: 'x', secretKey: 'y', environment: 'sandbox' }) },
    'lib/email': { sendMailerRenewalReminder: async () => {} },
  });
  return { svc: load('services/mailer/subscription'), plans: load('lib/mailer/plans'), fake };
}

test('plans: order ids round-trip and never collide with event-plan ids', () => {
  const plans = makeLoader()('lib/mailer/plans');
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const remote = plans.mailerCashfreeOrderId(id);
  assert.equal(remote, 'ems_0f8fad5bd9cb469fa16570867728950e');
  assert.ok(remote.length <= 45);
  assert.equal(plans.localMailerOrderId(remote), id);
  assert.equal(plans.localMailerOrderId('em_0f8fad5bd9cb469fa16570867728950e'), null);
  assert.equal(plans.isMailerPlan('growth'), true);
  assert.equal(plans.isMailerPlan('celebration'), false);
});

test('plans: entitlement states — trial, active, expired, none', () => {
  const plans = makeLoader()('lib/mailer/plans');
  const now = Date.UTC(2026, 11, 23);
  const iso = (ms) => new Date(ms).toISOString();
  assert.equal(plans.entitlementFrom(null, 0, now).state, 'expired');
  const trial = plans.entitlementFrom({ plan: 'starter', is_trial: true, period_end: iso(now + 5 * DAY) }, 10, now);
  assert.equal(trial.state, 'trial');
  assert.equal(trial.daysLeft, 5);
  assert.equal(trial.limits.emailsPerMonth, 5000);
  const active = plans.entitlementFrom({ plan: 'business', is_trial: false, period_end: iso(now + 30 * DAY) }, 0, now);
  assert.equal(active.state, 'active');
  assert.equal(active.limits.contacts, 20000);
  assert.equal(plans.entitlementFrom({ plan: 'growth', is_trial: false, period_end: iso(now - 1) }, 0, now).state, 'expired');
  assert.equal(plans.usageMonth(Date.UTC(2026, 11, 31, 20)), '2027-01'); // 01:30 on 1 Jan in India
});

test('limits: the platform owner is never limited', async () => {
  const { svc } = loadService({ admins: [{ id: 'own', role: 'owner' }] });
  const ent = await svc.requireMailerSend('own', 10_000_000);
  assert.equal(ent.state, 'unlimited');
});

test('limits: a new Business Owner gets a 14-day Starter trial, then email caps apply', async () => {
  const tables = { admins: [{ id: 'u1', role: 'client' }], mailer_usage: [{ user_id: 'u1', month: makeLoader()('lib/mailer/plans').usageMonth(), emails: 4990 }] };
  const { svc } = loadService(tables);
  const ent = await svc.getMailerEntitlement('u1');
  assert.equal(ent.state, 'trial');
  assert.equal(ent.plan, 'starter');
  assert.ok(ent.daysLeft === 14);
  assert.equal(tables.mailer_subscriptions.length, 1);
  await svc.requireMailerSend('u1', 10);
  await assert.rejects(() => svc.requireMailerSend('u1', 11), /5,000 emails this month \(10 left\)/);
});

test('limits: an ended plan blocks sending, new contacts and posting, but not editing', async () => {
  const tables = {
    admins: [{ id: 'u2', role: 'client' }],
    mailer_subscriptions: [{ user_id: 'u2', plan: 'growth', is_trial: false, period_end: new Date(Date.now() - DAY).toISOString() }],
  };
  const { svc } = loadService(tables);
  await assert.rejects(() => svc.requireMailerSend('u2', 1), /plan has ended/);
  await assert.rejects(() => svc.requireContactRoom('u2', 10, 1), /plan has ended/);
  await svc.requireContactRoom('u2', 10, 0);
  await assert.rejects(() => svc.requireActivePlan('u2'), /plan has ended/);
});

test('limits: contacts and social accounts follow the plan', async () => {
  const tables = {
    admins: [{ id: 'u3', role: 'client' }],
    mailer_subscriptions: [{ user_id: 'u3', plan: 'starter', is_trial: false, period_end: new Date(Date.now() + 10 * DAY).toISOString() }],
  };
  const { svc } = loadService(tables);
  await svc.requireContactRoom('u3', 999, 1);
  await assert.rejects(() => svc.requireContactRoom('u3', 1000, 1), /allows 1,000 contacts/);
  await svc.requireSocialRoom('u3', 0);
  await assert.rejects(() => svc.requireSocialRoom('u3', 1), /allows 1 social media account/);
});

test('limits: until the migration is applied, accounts stay unlimited', async () => {
  const { svc } = loadService({ admins: [{ id: 'u4', role: 'client' }] }, { missing: true });
  const ent = await svc.requireMailerSend('u4', 1_000_000);
  assert.equal(ent.state, 'unlimited');
});

test('usage: sent emails are added with the month; zero is not recorded', async () => {
  const { svc, fake, plans } = loadService({ admins: [] });
  await svc.recordMailerEmails('u5', 0);
  await svc.recordMailerEmails('u5', 42);
  assert.deepEqual(fake.rpcCalls, [{ fn: 'add_mailer_usage', args: { uid: 'u5', usage_month: plans.usageMonth(), sent: 42 } }]);
});
