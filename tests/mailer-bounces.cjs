/* eslint-disable @typescript-eslint/no-require-imports */
// Bounce protection for EveryMoment (shared) sending — run with: node --test tests/mailer-bounces.cjs
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { load, stubs, mail, docs, reset } = require('./mailer-fakes.cjs');

const notices = [];
stubs.set('lib/email', { sendMailerPausedNotification: async (n) => void notices.push(n) });
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({ from: () => ({ select: () => ({ eq: (_, id) => ({ maybeSingle: async () => ({ data: { email: `${id}@host.example` } }) }) }) }) }) });

const store = load('services/mailer-email-config/store');
const live = load('services/mailer/live-mailer');
const usage = load('services/mailer/plan-usage');
const health = load('services/mailer/shared-health');
const events = load('services/mailer/delivery-events');
const { pauseNeeded } = load('lib/mailer/sending-health');
const route = load('app/api/webhooks/resend-mailer/route');

const SECRET = `whsec_${Buffer.from('a-test-signing-secret').toString('base64')}`;
beforeEach(() => { reset(); notices.length = 0; process.env.MAILER_SHARED_RESEND_WEBHOOK_SECRET = SECRET; });

async function company(t) {
  const c = await store.saveEmailConfig(t, t, { label: 'HR', provider: 'shared', senderName: 'HR', fromEmail: `hr@${t}.example`, replyToEmail: '', replyToName: '', smtpHost: '', smtpPort: 465, encryption: 'ssl', smtpUsername: '', authEnabled: false, newPassword: '', dkimSelector: '', isDefault: true, sendingEnabled: true });
  mail.domains.forEach((d) => { d.status = 'verified'; });
  await store.testEmailConfigConnection(t, t, c.id);
  assert.equal((await store.sendEmailConfigTestEmail(t, t, c.id, 'me@acme.example')).ok, true);
  await usage.setPlan(t, 'team', 'owner');
  return c;
}
const person = (i) => ({ firstName: `P${i}`, lastName: 'X', email: `p${i}@people.example`, company: '', phone: '', eventIds: [], roles: ['employee'], dateOfBirth: '', joiningDate: '', department: '', subscribed: true });
async function campaign(t, count, from = 0) {
  const people = await live.runMailerMethod(t, 'importContacts', [Array.from({ length: count }, (_, i) => person(from + i)), null]);
  return live.runMailerMethod(t, 'saveCampaign', [{ kind: 'announcement', name: `C${from}`, eventId: null, templateId: null, subject: 'Hi', preheader: '', body: 'Hello', ctaLabel: '', ctaUrl: '', senderName: '', audience: { listIds: [], contactIds: people.map((p) => p.id), eventIds: [], roles: [] } }]);
}
const send = (t, c) => live.sendCampaignLive(t, c.id, null, 'https://x.example');
const data = (t) => live.runMailerMethod(t, 'load', []);
const report = (t, r, type = 'email.bounced', bounce = { type: 'Permanent', subType: 'General' }) =>
  events.handleDeliveryEvent({ type, data: { email_id: r.providerMessageId, from: `HR <hr@${t}.example>`, to: [r.email], tags: { company: t }, bounce } });

function request(body, { secret = SECRET, at = Date.now(), id = 'msg_1', signed = body } = {}) {
  const ts = String(Math.floor(at / 1000));
  const sig = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${ts}.${signed}`).digest('base64');
  return new Request('https://x.example/api/webhooks/resend-mailer', { method: 'POST', body, headers: { 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': `v1,bm90aGluZw== v1,${sig}` } });
}

test('only reports Resend signed recently are accepted', async () => {
  const body = JSON.stringify({ type: 'email.bounced', data: { email_id: 'x', from: 'a@b.example', to: ['gone@people.example'], bounce: { type: 'Permanent' } } });
  for (const bad of [
    request(body, { secret: `whsec_${Buffer.from('other').toString('base64')}` }),
    request(body, { signed: `${body} ` }),
    request(body, { at: Date.now() - 10 * 60_000 }),
    new Request('https://x.example', { method: 'POST', body }),
  ]) assert.equal((await route.POST(bad)).status, 401);
  assert.deepEqual(await health.blockReasons(['gone@people.example']), [null]);
  assert.equal((await route.POST(request(body))).status, 200);
  assert.deepEqual(await health.blockReasons(['gone@people.example']), ['bounced']);
  delete process.env.MAILER_SHARED_RESEND_WEBHOOK_SECRET;
  assert.equal((await route.POST(request(body))).status, 503);
});

test("our check accepts the example signature from Svix's documentation", () => {
  const headers = { id: 'msg_p5jXN8AQM9LWM0D4loKWxJek', timestamp: '1614265330', signature: 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=' };
  assert.equal(events.verifyWebhook('whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', headers, '{"test": 2432232314}', 1614265330_000), true);
});

test('a bounce blocks the address, shows in the campaign, and no company can email it again', async () => {
  await company('a');
  await company('b');
  const sent = await send('a', await campaign('a', 3));
  assert.deepEqual(mail.sent.at(-1).tags, [{ name: 'company', value: 'a' }]);
  const gone = sent.recipients[1];
  await report('a', gone);
  await report('a', gone); // Resend repeats reports

  const after = await data('a');
  assert.equal(after.campaigns[0].recipients[1].status, 'bounced');
  assert.equal(after.contacts.find((c) => c.email === gone.email).subscribed, false);
  assert.equal(after.optOuts[0].reason, 'bounced');
  assert.equal((await live.runMailerMethod('a', 'planUsage', [])).shared.bounced, 1);

  // Another company with the same address: skipped, and given back.
  mail.sent = [];
  const before = await usage.emailsUsed('b');
  const other = await send('b', await campaign('b', 3));
  assert.equal(mail.sent.length, 2);
  assert.match(other.recipients.find((r) => r.email === gone.email).error, /bounced, so it's blocked/);
  assert.equal(await usage.emailsUsed('b'), before + 2);
  assert.equal(await health.unblockAddress(gone.email), true);
  assert.deepEqual(await health.blockReasons([gone.email]), [null]);
});

test('soft bounces and other events change nothing', async () => {
  await company('a');
  const [r] = (await send('a', await campaign('a', 1))).recipients;
  await report('a', r, 'email.bounced', { type: 'Transient', subType: 'MailboxFull' });
  await report('a', r, 'email.delivered');
  assert.deepEqual(await health.blockReasons([r.email]), [null]);
  assert.equal((await data('a')).campaigns[0].recipients[0].status, 'sent');
});

test('suppressed addresses are blocked but not counted as new bounces', async () => {
  await company('a');
  const { recipients } = await send('a', await campaign('a', 10));
  for (const r of recipients.slice(0, 5)) await report('a', r, 'email.suppressed');
  for (const r of recipients.slice(5)) await report('a', r, 'email.bounced', { type: 'Permanent', subType: 'Suppressed' });
  assert.equal((await health.blockReasons(recipients.map((r) => r.email))).every(Boolean), true);
  assert.equal((await health.sendingHealth('a')).paused, null);
});

test('too many bounces pause that company only, until the owner resumes it', async () => {
  const config = await company('a');
  await company('b');
  const { recipients } = await send('a', await campaign('a', 20));
  for (const r of recipients.slice(0, 4)) await report('a', r);
  assert.equal((await health.sendingHealth('a')).paused, null);
  for (const r of recipients.slice(4, 7)) await report('a', r);
  assert.equal((await health.sendingHealth('a')).paused.reason, 'bounces');
  assert.equal(notices.length, 1);
  assert.equal(notices[0].companyEmail, 'a@host.example');

  mail.sent = [];
  const next = await campaign('a', 2, 50);
  await assert.rejects(send('a', next), /paused for your company: 5 of 21 recent emails bounced/);
  assert.equal((await data('a')).campaigns.find((c) => c.id === next.id).status, 'draft');
  await assert.rejects(store.sendEmailConfigTestEmail('a', 'a', config.id, 'me@acme.example'), /paused for your company/);
  assert.equal(mail.sent.length, 0);
  assert.equal((await usage.reserveEmails('a', 5, { provider: 'shared', partial: true })).granted, 0);
  assert.equal((await usage.reserveEmails('a', 5, { provider: 'google' })).granted, 5); // their own account
  await send('b', await campaign('b', 2, 80));
  assert.equal(mail.sent.length, 2);

  await health.setSharedPause('a', false);
  await report('a', recipients[8]); // one more doesn't pause it again
  await send('a', next);
  assert.equal(mail.sent.length, 4);
});

test('a pause stops a campaign that is already being sent', async () => {
  await company('a');
  const c = await campaign('a', 30);
  const realNow = Date.now;
  let shift = 0;
  Date.now = () => realNow() + shift;
  mail.sent = [];
  const push = mail.sent.push;
  mail.sent.push = function (...x) {
    const n = push.apply(this, x);
    if (n === 10) { void health.setSharedPause('a', true); shift = 11_000; }
    return n;
  };
  try {
    const done = await send('a', c);
    assert.ok(mail.sent.length < 15, `${mail.sent.length} sent`);
    assert.match(done.recipients.at(-1).error, /paused for your company/);
  } finally {
    Date.now = realNow;
  }
});

test('a bounce reported while the campaign is still sending is not overwritten', async () => {
  await company('a');
  const c = await campaign('a', 3);
  mail.sent = [];
  const push = mail.sent.push;
  let reported;
  mail.sent.push = function (x) {
    const n = push.call(this, x);
    if (n === 1) reported = report('a', { providerMessageId: 'm1', email: x.to[0] });
    return n;
  };
  const sent = await send('a', c);
  await reported;
  const first = (await data('a')).campaigns[0].recipients[0];
  assert.equal(first.status, 'bounced');
  assert.equal(sent.recipients.length, 3);
});

test('spam reports: block, do-not-email, and pause at the second one', async () => {
  await company('a');
  const { recipients } = await send('a', await campaign('a', 5));
  await report('a', recipients[0]);
  await report('a', recipients[0], 'email.complained');
  assert.deepEqual(await health.blockReasons([recipients[0].email]), ['complaint']);
  assert.equal((await data('a')).optOuts[0].reason, 'complaint');
  assert.equal((await health.sendingHealth('a')).paused, null);
  await report('a', recipients[1], 'email.complained');
  assert.equal((await health.sendingHealth('a')).paused.reason, 'complaints');
  const contact = (await data('a')).contacts.find((c) => c.email === recipients[1].email);
  await assert.rejects(live.runMailerMethod('a', 'saveContact', [{ ...contact, subscribed: true }, contact.id]), /do-not-email list/);
});

test('correcting a bounced address keeps the recorded permission', async () => {
  await company('a');
  const contact = await live.runMailerMethod('a', 'saveContact', [{ ...person(1), permission: { basis: 'employment', source: 'HR list' } }]);
  const [r] = (await send('a', await live.runMailerMethod('a', 'saveCampaign', [{ kind: 'announcement', name: 'C', eventId: null, templateId: null, subject: 'Hi', preheader: '', body: 'Hello', ctaLabel: '', ctaUrl: '', senderName: '', audience: { listIds: [], contactIds: [contact.id], eventIds: [], roles: [] } }]))).recipients;
  await report('a', r);
  const back = await live.runMailerMethod('a', 'saveContact', [{ ...contact, subscribed: true, resubscribe: true }, contact.id]);
  assert.equal(back.subscribed, true);
  assert.deepEqual([back.permission.basis, back.permission.source], ['employment', 'HR list']);
});

test('team announcements skip blocked addresses in a batch', async () => {
  await company('a');
  await live.runMailerMethod('a', 'importContacts', [[0, 1, 2, 3, 4].map((i) => ({ ...person(i), dateOfBirth: i ? '' : '1990-05-12' })), null]);
  const { automationSettingsOf } = load('lib/mailer/automations');
  const { ANNOUNCEMENT_KINDS } = load('lib/mailer/announcements');
  const settings = automationSettingsOf(await data('a'));
  for (const k of ANNOUNCEMENT_KINDS) settings.rules[k].enabled = true;
  await live.runMailerMethod('a', 'saveAutomationSettings', [settings]);
  await health.blockAddress('p2@people.example', 'bounced');
  mail.sent = [];
  await live.runAutomationsLive('a', { date: '2026-05-12', origin: 'https://x.example', parts: { personal: false, announcements: true } });
  assert.ok(mail.sent.length >= 3);
  assert.ok(mail.sent.every((m) => m.to[0] !== 'p2@people.example'));
  const log = [...docs].filter(([k]) => k.includes('/announcementLog/')).map(([, v]) => v);
  assert.equal(log.find((l) => l.recipientEmail === 'p2@people.example').status, 'failed');
  assert.ok(log.filter((l) => l.status === 'sent').every((l) => l.messageId));
});

test('reports for a deleted company or an unknown domain are harmless', async () => {
  await events.handleDeliveryEvent({ type: 'email.bounced', data: { email_id: 'x', from: 'z@nobody.example', to: ['q@people.example'], bounce: { type: 'Permanent' } } });
  await report('gone', { providerMessageId: 'x', email: 'q@people.example' });
  assert.equal([...docs.keys()].some((k) => k.startsWith('mailerTenants/')), false);
  assert.equal(await events.handleDeliveryEvent(null), 'ignored');
});

test('pause thresholds sit at Resend\'s limits and ignore tiny numbers', () => {
  const p = (sent, bounced, complained) => pauseNeeded({ sent, bounced, complained }, 'now')?.reason ?? null;
  assert.equal(p(10, 4, 1), null);
  assert.equal(p(125, 5, 0), 'bounces');
  assert.equal(p(126, 5, 0), null);
  assert.equal(p(2_500, 0, 2), 'complaints');
  assert.equal(p(3_000, 0, 2), null);
});
