/* eslint-disable @typescript-eslint/no-require-imports */
// Resend Broadcast rules (lib/mailer/broadcast.ts) — run with: node --test tests/mailer-broadcast.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const cache = new Map();
// Loads a .ts file (and its "@/..." imports) as CommonJS, so the real modules are tested together.
function load(rel) {
  const file = path.join(root, rel.endsWith('.ts') ? rel : `${rel}.ts`);
  if (cache.has(file)) return cache.get(file).exports;
  const m = new Module(file);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  cache.set(file, m);
  const req = m.require.bind(m);
  m.require = (name) => (name.startsWith('@/') ? load(name.slice(2)) : req(name));
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  m._compile(out, file);
  return m.exports;
}

const {
  broadcastBlocker,
  planAudienceSync,
  desiredAudience,
  audienceFingerprint,
  broadcastTokenValues,
  toBroadcastContent,
  BROADCAST_UNSUBSCRIBE_SENTINEL,
  RESEND_PLACEHOLDERS,
} = load('lib/mailer/broadcast');
const { renderEmail } = load('lib/mailer/email-html');
const { tokenValuesFor } = load('lib/mailer/tokens');

const lists = [{ id: 'l1' }, { id: 'l2' }];
const campaign = (over = {}) => ({
  audience: { contactIds: [], listIds: ['l1'] },
  subject: 'Happy Diwali from Acme',
  preheader: '',
  body: 'Dear {{first_name}}, wishing you light.',
  ctaLabel: '',
  ctaUrl: '',
  ...over,
});

test('broadcastBlocker: one List only, no per-person subject ({{company_name}} is the same for everyone)', () => {
  assert.equal(broadcastBlocker(campaign(), lists), null);
  assert.match(broadcastBlocker(campaign({ audience: { contactIds: [], listIds: ['l1', 'l2'] } }), lists), /exactly one List/);
  assert.match(broadcastBlocker(campaign({ audience: { contactIds: ['c1'], listIds: ['l1'] } }), lists), /exactly one List/);
  assert.match(broadcastBlocker(campaign({ audience: { contactIds: [], listIds: [] } }), lists), /exactly one List/);
  assert.match(broadcastBlocker(campaign({ audience: { contactIds: [], listIds: ['gone'] } }), lists), /no longer exists/);
  assert.match(broadcastBlocker(campaign({ subject: 'Hi {{ first_name }}' }), lists), /subject/);
  assert.equal(broadcastBlocker(campaign({ body: 'From all of us at {{company_name}} ({{company}})' }), lists), null);
});

test('planAudienceSync: creates, updates, removes, and honours Resend unsubscribes', () => {
  const desired = desiredAudience([
    { email: 'New@X.example', firstName: 'Nia', lastName: '' },
    { email: 'same@x.example', firstName: 'Sam', lastName: 'S' },
    { email: 'renamed@x.example', firstName: 'Rita', lastName: 'R' },
    { email: 'optout@x.example', firstName: 'Omar', lastName: '' },
    { email: 'new@x.example', firstName: 'Dup', lastName: '' }, // duplicate email, dropped
  ]);
  const remote = [
    { id: 'r1', email: 'same@x.example', first_name: 'Sam', last_name: 'S', unsubscribed: false },
    { id: 'r2', email: 'renamed@x.example', first_name: 'Reeta', last_name: 'R', unsubscribed: false },
    { id: 'r3', email: 'optout@x.example', first_name: 'Omar', last_name: '', unsubscribed: true },
    { id: 'r4', email: 'left@x.example', first_name: 'L', last_name: '', unsubscribed: false },
    { id: 'r5', email: 'oldoptout@x.example', first_name: 'O', last_name: '', unsubscribed: true },
  ];
  const plan = planAudienceSync(desired, remote);
  assert.deepEqual(plan.unsubscribedInResend, ['optout@x.example']);
  assert.deepEqual(plan.desired.map((d) => d.email), ['new@x.example', 'same@x.example', 'renamed@x.example']);
  assert.deepEqual(plan.ops, [
    { type: 'create', email: 'new@x.example', firstName: 'Nia', lastName: '' },
    { type: 'update', id: 'r2', email: 'renamed@x.example', firstName: 'Rita', lastName: 'R' },
    { type: 'remove', id: 'r4', email: 'left@x.example' },
  ]);
  // Already in sync → nothing to do.
  const synced = [{ id: 'a', email: 'same@x.example', first_name: 'Sam', last_name: 'S', unsubscribed: false }];
  assert.deepEqual(planAudienceSync(desiredAudience([{ email: 'same@x.example', firstName: 'Sam', lastName: 'S' }]), synced).ops, []);
});

test('audienceFingerprint: order-independent, changes when a name or member changes', () => {
  const a = [{ email: 'a@x.example', firstName: 'A', lastName: '' }, { email: 'b@x.example', firstName: 'B', lastName: '' }];
  assert.equal(audienceFingerprint(a), audienceFingerprint([...a].reverse()));
  assert.notEqual(audienceFingerprint(a), audienceFingerprint([a[0], { ...a[1], firstName: 'Bee' }]));
  assert.notEqual(audienceFingerprint(a), audienceFingerprint([a[0]]));
});

test('broadcast email: per-person tokens and unsubscribe link become Resend placeholders', () => {
  const content = {
    subject: 'Season greetings from {{sender_name}}',
    preheader: 'For {{first_name}}',
    body: 'Dear {{first_name}} {{last_name}} ({{email}}), happy holidays! — {{full_name}}',
    ctaLabel: '',
    ctaUrl: '',
  };
  const values = broadcastTokenValues(tokenValuesFor(null, null, 'Team Acme'));
  const rendered = renderEmail('announcement', content, values, { unsubscribeUrl: BROADCAST_UNSUBSCRIBE_SENTINEL });
  const html = toBroadcastContent(rendered.html);
  const text = toBroadcastContent(rendered.text);
  for (const out of [html, text]) {
    assert.ok(out.includes(RESEND_PLACEHOLDERS.firstName), 'first name placeholder');
    assert.ok(out.includes(RESEND_PLACEHOLDERS.lastName), 'last name placeholder');
    assert.ok(out.includes(RESEND_PLACEHOLDERS.email), 'email placeholder');
    assert.ok(out.includes(RESEND_PLACEHOLDERS.unsubscribeUrl), 'unsubscribe placeholder');
    assert.ok(!/EMBCAST|everymoment-broadcast\.invalid/.test(out), 'no sentinel left');
  }
  assert.equal(rendered.subject, 'Season greetings from Team Acme');
});
