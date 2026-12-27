/* eslint-disable @typescript-eslint/no-require-imports */
// Event Mailer plans + EveryMoment (shared) sending — run with: node --test tests/mailer-plans.cjs
// The real services run against an in-memory Firestore and a fake Resend, so this is offline and sends nothing.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { load, mail, docs, db, reset } = require('./mailer-fakes.cjs');

const store = load('services/mailer-email-config/store');
const live = load('services/mailer/live-mailer');
const usage = load('services/mailer/plan-usage');
const { usageMonth } = load('lib/mailer/plans');

beforeEach(reset);

const input = (over = {}) => ({ label: 'HR', provider: 'shared', senderName: 'HR Team', fromEmail: 'hr@acme.example', replyToEmail: '', replyToName: '', smtpHost: '', smtpPort: 465, encryption: 'ssl', smtpUsername: '', authEnabled: false, newPassword: '', dkimSelector: '', isDefault: true, sendingEnabled: true, ...over });
const verifyDomains = () => mail.domains.forEach((d) => { d.status = 'verified'; d.records.forEach((r) => (r.status = 'verified')); });
const setUsed = (t, emails) => docs.set(`mailerTenants/${t}/usage/${usageMonth(Date.now())}`, { emails });

async function company(t, over) {
  const c = await store.saveEmailConfig(t, t, input(over));
  verifyDomains();
  assert.equal((await store.testEmailConfigConnection(t, t, c.id)).ok, true);
  assert.equal((await store.sendEmailConfigTestEmail(t, t, c.id, 'me@acme.example')).ok, true);
  mail.sent = [];
  return c;
}
const person = (i) => ({ firstName: `P${i}`, lastName: 'X', email: `p${i}@people.example`, company: '', phone: '', eventIds: [], roles: ['employee'], dateOfBirth: '', joiningDate: '', department: '', subscribed: true });
async function campaign(t, count, from = 0) {
  const people = await live.runMailerMethod(t, 'importContacts', [Array.from({ length: count }, (_, i) => person(from + i)), null]);
  assert.equal(people.length, count);
  return live.runMailerMethod(t, 'saveCampaign', [{ kind: 'announcement', name: `C${from}`, eventId: null, templateId: null, subject: 'Hi', preheader: '', body: 'Hello', ctaLabel: '', ctaUrl: '', senderName: '', audience: { listIds: [], contactIds: people.map((p) => p.id), eventIds: [], roles: [] } }]);
}
const send = (t, c) => live.sendCampaignLive(t, c.id, null, 'https://x.example');

test('shared sending needs no key from the company, and only works once its domain is verified', async () => {
  const c = await store.saveEmailConfig('a', 'a', input());
  assert.equal(c.hasPassword, false);
  assert.equal(c.authEnabled, false);
  const before = await store.testEmailConfigConnection('a', 'a', c.id);
  assert.equal(before.ok, false);
  assert.match(before.message, /isn't verified yet/);
  assert.equal((await store.sendEmailConfigTestEmail('a', 'a', c.id, 'me@acme.example')).ok, false);
  assert.equal(mail.sent.length, 0);
  assert.equal(await usage.emailsUsed('a'), 0); // the refused test was given back
  verifyDomains();
  assert.equal((await store.getSharedDomain('a', 'a', c.id, true)).verified, true);
  assert.equal((await store.testEmailConfigConnection('a', 'a', c.id)).ok, true);
  assert.equal((await store.sendEmailConfigTestEmail('a', 'a', c.id, 'me@acme.example')).ok, true);
  assert.equal(mail.sent[0].key, 're_shared_key_123');
  assert.equal(await usage.emailsUsed('a'), 1);
});

test("one company can never use another company's domain, verified or not", async () => {
  await store.saveEmailConfig('a', 'a', input());
  await assert.rejects(store.saveEmailConfig('b', 'b', input({ fromEmail: 'ceo@acme.example' })), /already in use by another account/);
  verifyDomains();
  await assert.rejects(store.saveEmailConfig('b', 'b', input({ fromEmail: 'ceo@acme.example' })), /already in use by another account/);
  assert.equal((await store.listEmailConfigs('b')).length, 0);

  // Even with b's stored configuration tampered to point at a's domain, nothing is sent.
  const own = await company('b', { fromEmail: 'hr@bolt.example' });
  await db.collection('mailerTenants/b/emailConfigs').doc(own.id).update({ from_email: 'ceo@acme.example' });
  const c = await campaign('b', 1);
  await send('b', c);
  assert.equal(mail.sent.length, 0);
});

test('mailbox domains, a second domain, and a domain already in our Resend account are refused', async () => {
  await assert.rejects(store.saveEmailConfig('a', 'a', input({ fromEmail: 'acme@gmail.com' })), /own domain/);
  await store.saveEmailConfig('a', 'a', input());
  await assert.rejects(store.saveEmailConfig('a', 'a', input({ fromEmail: 'x@other.example' })), /one domain per company/);
  mail.domains.set('ours', { id: 'ours', name: 'everymoment.example', status: 'verified', records: [] });
  await assert.rejects(store.saveEmailConfig('b', 'b', input({ fromEmail: 'x@everymoment.example' })));
  assert.equal(docs.has('mailerSharedDomains/everymoment.example'), false);
});

test('changing or deleting a shared configuration frees its domain', async () => {
  const c = await store.saveEmailConfig('a', 'a', input());
  await store.saveEmailConfig('a', 'a', input({ fromEmail: 'hr@new.example' }), c.id);
  assert.deepEqual([...mail.domains.values()].map((d) => d.name), ['new.example']);
  await store.deleteEmailConfig('a', 'a', c.id);
  assert.equal(mail.domains.size, 0);
  assert.equal(docs.has('mailerSharedDomains/new.example'), false);
});

test('EveryMoment sending is not offered without the key', async () => {
  const key = process.env.MAILER_SHARED_RESEND_API_KEY;
  delete process.env.MAILER_SHARED_RESEND_API_KEY;
  try {
    await assert.rejects(store.saveEmailConfig('a', 'a', input()), /isn't set up on this server/);
  } finally {
    process.env.MAILER_SHARED_RESEND_API_KEY = key;
  }
});

test('a campaign counts towards the month, gives failures back, and is refused whole when it does not fit', async () => {
  await company('a'); // 1 test email used
  mail.failFor.add('p1@people.example');
  const sent = await send('a', await campaign('a', 10));
  assert.equal(sent.recipients.filter((r) => r.status === 'sent').length, 9);
  assert.equal(await usage.emailsUsed('a'), 10);

  setUsed('a', 45); // Free: 50
  mail.sent = [];
  const big = await campaign('a', 6, 100);
  await assert.rejects(send('a', big), /Free plan includes 50 emails a month and has 5 left — this needs 6/);
  assert.equal(mail.sent.length, 0);
  const data = await live.runMailerMethod('a', 'load', []);
  assert.equal(data.campaigns.find((c) => c.id === big.id).status, 'draft');
  await usage.setPlan('a', 'team', 'owner');
  await send('a', big);
  assert.equal(mail.sent.length, 6);
});

test('two campaigns at the same moment cannot both use the last of the allowance', async () => {
  await company('a');
  const [one, two] = [await campaign('a', 30), await campaign('a', 30, 100)];
  const results = await Promise.allSettled([send('a', one), send('a', two)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(mail.sent.length, 30);
  assert.equal(await usage.emailsUsed('a'), 31);
});

test('automatic birthday emails send what fits and log the rest', async () => {
  await company('a');
  await live.runMailerMethod('a', 'importContacts', [[0, 1, 2].map((i) => ({ ...person(i), dateOfBirth: '1990-05-10' })), null]);
  const data = await live.runMailerMethod('a', 'load', []);
  const { automationSettingsOf } = load('lib/mailer/automations');
  const settings = automationSettingsOf(data);
  settings.rules.birthday.enabled = true;
  await live.runMailerMethod('a', 'saveAutomationSettings', [settings]);
  setUsed('a', 48);
  const run = await live.runAutomationsLive('a', { date: '2026-05-10', origin: 'https://x.example', parts: { personal: true, announcements: false } });
  assert.deepEqual(run.entries.map((e) => e.status).sort(), ['failed', 'sent', 'sent']);
  assert.match(run.entries.find((e) => e.status === 'failed').error, /50 emails a month/);
  assert.equal(await usage.emailsUsed('a'), 50);
});

test('team announcements stop at the allowance too', async () => {
  await company('a');
  await live.runMailerMethod('a', 'importContacts', [[0, 1, 2, 3, 4].map((i) => ({ ...person(i), dateOfBirth: i ? '' : '1990-05-12' })), null]);
  const { automationSettingsOf } = load('lib/mailer/automations');
  const { ANNOUNCEMENT_KINDS } = load('lib/mailer/announcements');
  const settings = automationSettingsOf(await live.runMailerMethod('a', 'load', []));
  for (const k of ANNOUNCEMENT_KINDS) settings.rules[k].enabled = true;
  await live.runMailerMethod('a', 'saveAutomationSettings', [settings]);
  setUsed('a', 48);
  const run = await live.runAutomationsLive('a', { date: '2026-05-12', origin: 'https://x.example', parts: { personal: false, announcements: true } });
  assert.ok(run.entries.length > 0);
  assert.equal(mail.sent.length, 2);
  assert.equal(await usage.emailsUsed('a'), 50);
});

test('Premium cannot put its 50,000 emails on the shared account', async () => {
  await usage.setPlan('a', 'premium', 'owner');
  setUsed('a', 2_999);
  assert.equal((await usage.reserveEmails('a', 1, { provider: 'shared' })).granted, 1);
  await assert.rejects(usage.reserveEmails('a', 1, { provider: 'shared' }), /Add your own Resend account/);
  process.env.MAILER_PLAN_LIMITS = 'on';
  assert.equal((await usage.reserveEmails('a', 300, { provider: 'resend' })).granted, 300);
});

test("with limits off, a company's own account and its contacts are not limited", async () => {
  setUsed('a', 9_999);
  assert.equal((await usage.reserveEmails('a', 300, { provider: 'google' })).granted, 300);
  assert.equal((await usage.reserveEmails('a', 300, { provider: 'resend' })).granted, 300);
  await campaign('a', 60);
});

test('with limits on, contacts and own-account emails follow the plan, and own Resend needs Premium', async () => {
  process.env.MAILER_PLAN_LIMITS = 'on';
  await campaign('a', 50);
  await assert.rejects(live.runMailerMethod('a', 'saveContact', [person(99)]), /Free plan allows 50 contacts/);
  const first = (await live.runMailerMethod('a', 'load', [])).contacts[0];
  await live.runMailerMethod('a', 'saveContact', [{ ...first, firstName: 'Edited' }, first.id]);
  await assert.rejects(usage.reserveEmails('a', 51, { provider: 'google' }), /50 emails a month/);
  await usage.setPlan('a', 'business', 'owner');
  await assert.rejects(usage.reserveEmails('a', 1, { provider: 'resend' }), /part of the Premium plan/);
  await live.runMailerMethod('a', 'saveContact', [person(99)]);
  const plan = await live.runMailerMethod('a', 'planUsage', []);
  assert.deepEqual([plan.plan, plan.contacts, plan.limitsOn], ['business', 51, true]);
  await assert.rejects(usage.setPlan('a', 'gold', 'owner'), /Pick a plan/);
});
