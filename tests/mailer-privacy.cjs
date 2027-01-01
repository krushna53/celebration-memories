/* eslint-disable @typescript-eslint/no-require-imports */
// Event Mailer privacy: opt-outs, permission records, erasing / exporting one person, deleting a company.
// Run with: node --test tests/mailer-privacy.cjs (offline, sends nothing)
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { load, stubs, mail, docs, db, reset } = require('./mailer-fakes.cjs');

const removedCards = [];
stubs.set('services/mailer/social-card', { removeSocialCard: async (t, url) => void (url && removedCards.push(url)) });
// Supabase: only what deleting an account touches.
const supa = { files: new Map(), deleted: [], listError: null, authDeleted: [] };
const query = (table) => {
  const q = { select: () => q, eq: () => q, neq: async () => ({ count: 0 }), maybeSingle: async () => ({ data: { id: 'a', role: 'client', event_id: null }, error: null }),
    delete: () => ({ eq: async () => (supa.deleted.push(table), { error: null }) }), then: (ok) => ok({ data: [], error: null }) };
  return q;
};
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({
  from: query,
  auth: { admin: { deleteUser: async (id) => (supa.authDeleted.push(id), { error: null }) } },
  storage: { from: () => ({
    list: async (p, { limit }) => ({ data: [...supa.files.keys()].filter((f) => f.startsWith(`${p}/`)).slice(0, limit).map((f) => ({ id: 'x', name: f.slice(p.length + 1) })), error: supa.listError }),
    remove: async (fs) => ({ data: fs.filter((f) => supa.files.delete(f)), error: null }),
  }) },
}) });

const live = load('services/mailer/live-mailer');
const store = load('services/mailer-email-config/store');
const { createUnsubscribeToken } = load('services/mailer/unsubscribe-token');
const { deleteAdminAccountAndAssets } = load('services/admin-danger-zone');
const { analyzeContactCsv } = load('lib/mailer/csv-import');
const { LocalStorageMailerRepository, memoryStore } = load('features/mailer/repository/local-storage-repository');

beforeEach(() => {
  reset();
  removedCards.length = 0;
  Object.assign(supa, { files: new Map(), deleted: [], listError: null, authDeleted: [] });
});

const call = (t, method, ...args) => live.runMailerMethod(t, method, args);
const person = (name, over = {}) => ({ firstName: name, lastName: 'Shah', email: `${name.toLowerCase()}@acme.example`, company: '', phone: '+91 1', eventIds: [], roles: ['employee'], dateOfBirth: '1990-01-05', joiningDate: '', department: '', subscribed: true, ...over });
const dataOf = (t) => JSON.parse(docs.get(`mailerTenants/${t}/mailer/data`).json);
const everything = () => JSON.stringify([...docs.entries()]);
const TODAY = new Date().toISOString().slice(0, 10);

test('an opt-out survives deleting and importing the person again', async () => {
  const asha = await call('a', 'saveContact', person('Asha'));
  assert.equal(await live.unsubscribeByToken(createUnsubscribeToken('a', asha.id)), true);
  await call('a', 'deleteContact', asha.id);
  assert.equal(dataOf('a').contacts.length, 0);
  assert.deepEqual(dataOf('a').optOuts.map((o) => o.email), ['asha@acme.example']);

  const [again] = await call('a', 'importContacts', [person('Asha', { email: ' ASHA@acme.example ' })], null);
  assert.equal(again.subscribed, false);
  // Adding or editing them as subscribed needs the admin's confirmation, which becomes the new record.
  await assert.rejects(call('a', 'saveContact', person('Asha'), again.id), /do-not-email list/);
  const back = await call('a', 'saveContact', { ...person('Asha'), resubscribe: true }, again.id);
  assert.equal(back.subscribed, true);
  assert.equal(back.permission.basis, 'consent');
  assert.deepEqual(dataOf('a').optOuts, []);
});

test('an import cannot confirm on somebody\'s behalf, and an exported "Subscribed: No" stays no', async () => {
  await call('a', 'addDoNotEmail', 'asha@acme.example');
  const [c] = await call('a', 'importContacts', [{ ...person('Asha'), resubscribe: true }], null);
  assert.equal(c.subscribed, false);
  const rows = analyzeContactCsv('Email,Subscribed\nx@a.example,No\ny@a.example,Yes\nz@a.example,\n', [], { eventIds: [] }).toImport;
  assert.deepEqual(rows.map((r) => r.subscribed), [false, true, true]);
});

test('putting a contact on the list unsubscribes them; data from before the list is brought in step', async () => {
  const c = await call('a', 'saveContact', person('Asha'));
  await call('a', 'addDoNotEmail', 'Asha@acme.example');
  assert.equal(dataOf('a').contacts.find((x) => x.id === c.id).subscribed, false);
  await assert.rejects(call('a', 'addDoNotEmail', 'nope'), /valid email/);

  const old = dataOf('a');
  delete old.optOuts;
  docs.set('mailerTenants/a/mailer/data', { json: JSON.stringify(old) });
  await call('a', 'deleteContact', c.id);
  assert.deepEqual(dataOf('a').optOuts.map((o) => o.email), ['asha@acme.example']);
});

test('permission records are checked, dated, and kept when a contact is edited', async () => {
  const c = await call('a', 'saveContact', { ...person('Asha'), permission: { basis: 'employment', source: ' Joining form ', date: '2025-04-01' } });
  assert.deepEqual([c.permission.basis, c.permission.source, c.permission.date], ['employment', 'Joining form', '2025-04-01']);
  assert.ok(c.permission.recordedAt);
  assert.deepEqual((await call('a', 'saveContact', person('Asha', { phone: '2' }), c.id)).permission, c.permission);
  assert.equal((await call('a', 'saveContact', { ...person('Ravi'), permission: { basis: 'made-up' } })).permission, undefined);
});

/** A company with a sent campaign, logs and social posts naming Asha and Ravi. */
async function history() {
  const asha = await call('a', 'saveContact', { ...person('Asha'), permission: { basis: 'employment', source: 'HR', date: '2025-04-01' } });
  const ravi = await call('a', 'saveContact', person('Ravi'));
  const list = await call('a', 'saveList', { name: 'Team', description: '', contactIds: [asha.id, ravi.id] });
  const data = dataOf('a');
  const recipient = (c) => ({ contactId: c.id, email: c.email, name: `${c.firstName} Shah`, status: 'sent', providerMessageId: 'm1', error: null, events: [{ type: 'sent', at: TODAY }] });
  data.campaigns.push({ id: 'c1', name: 'Diwali', kind: 'diwali', subject: 'Hi', body: 'x', preheader: '', ctaLabel: '', ctaUrl: '', status: 'sent', simulated: false, sentAt: TODAY, audience: { contactIds: [asha.id, ravi.id], listIds: [] }, recipients: [recipient(asha), recipient(ravi)] });
  const entry = (over) => ({ kind: 'birthday', occasionDate: TODAY, status: 'sent', error: null, at: TODAY, ...over });
  data.automationLog = [
    entry({ key: `birthday:${asha.id}:x`, contactId: asha.id, contactName: 'Asha Shah', recipientEmail: asha.email }),
    entry({ key: 'hr', kind: 'hr_birthday_reminder', contactId: asha.id, contactName: 'Asha Shah', recipientEmail: ravi.email }),
    entry({ key: 's:summary', kind: 'birthday_announcement', contactId: asha.id, contactName: 'Asha Shah & Ravi Shah', recipientEmail: '5 people', celebrantIds: [asha.id, ravi.id] }),
  ];
  docs.set('mailerTenants/a/mailer/data', { json: JSON.stringify(data) });
  const log = (id, to, who, status = 'sent') => docs.set(`mailerTenants/a/announcementLog/${id}`, { key: `birthday_announcement:${TODAY}:${to.email}:${who.map((w) => w.id)}`, automationType: 'birthday_announcement', celebrantIds: who.map((w) => w.id), celebrantNames: who.map((w) => `${w.firstName} Shah`), date: TODAY, recipientEmail: to.email, status, at: TODAY });
  log('toAsha', asha, [ravi]);
  log('aboutAsha', ravi, [asha]);
  log('both', ravi, [asha, ravi]);
  log('inFlight', asha, [ravi], 'sending');
  const post = (id, over) => docs.set(`mailerTenants/a/socialPosts/${id}`, { id, kind: 'birthday', date: TODAY, celebrantIds: [asha.id, ravi.id], celebrantNames: ['Asha Shah', 'Ravi Shah'], years: [0, 0], caption: 'Happy birthday Asha', captions: { linkedin: 'Asha!' }, imageUrl: `card-${id}`, images: { linkedin: `li-${id}` }, status: 'draft', targets: {}, ...over });
  post('draft', {});
  post('live', { status: 'posted', targets: { linkedin: { status: 'posted', url: 'https://www.linkedin.com/feed/update/1/' } } });
  return { asha, ravi, list };
}

test('deleting someone removes them from campaigns, logs and social posts, and leaves colleagues alone', async () => {
  const { asha, ravi, list } = await history();
  const result = await call('a', 'deleteContact', asha.id, { doNotEmail: false });
  assert.deepEqual(result, { found: true, livePosts: ['https://www.linkedin.com/feed/update/1/'] });
  assert.ok(!/asha/i.test(everything()), 'no trace of the name or address');

  const data = dataOf('a');
  assert.deepEqual(data.lists.find((l) => l.id === list.id).contactIds, [ravi.id]);
  assert.deepEqual(data.campaigns[0].recipients.map((r) => [r.name, r.email, r.status]), [['Deleted contact', '', 'sent'], ['Ravi Shah', ravi.email, 'sent']]);
  assert.deepEqual(data.automationLog.map((e) => e.contactName), ['Deleted contact', 'Deleted contact', 'Deleted contact & Ravi Shah']);
  const ids = (c) => [...docs.keys()].filter((k) => k.includes(`/${c}/`)).map((k) => k.split('/').pop()).sort();
  assert.deepEqual(ids('announcementLog'), ['both', 'inFlight']);
  assert.equal(docs.get('mailerTenants/a/announcementLog/both').recipientEmail, ravi.email);
  assert.deepEqual(ids('socialPosts'), ['live']);
  assert.deepEqual(removedCards.sort(), ['card-draft', 'card-live', 'li-draft', 'li-live']);
});

test('if the logs cannot be cleared the contact stays, so deleting can be tried again', async () => {
  const { asha } = await history();
  const batch = db.batch;
  db.batch = () => { throw new Error('offline'); };
  await assert.rejects(call('a', 'deleteContact', asha.id), /try again/);
  db.batch = batch;
  assert.equal(dataOf('a').contacts.length, 2);
  await call('a', 'deleteContact', asha.id);
  assert.ok(!/asha/i.test(everything()));
});

test('erasing by address reaches people deleted earlier, but not whoever now has the contact', async () => {
  const { asha, ravi } = await history();
  const data = dataOf('a');
  data.contacts = data.contacts.filter((c) => c.id !== asha.id); // deleted before erasing existed
  data.campaigns[0].recipients[1].email = 'typo@acme.example'; // Ravi's address was corrected after this went out
  docs.set('mailerTenants/a/mailer/data', { json: JSON.stringify(data) });
  assert.equal((await call('a', 'erasePerson', 'asha@acme.example', { doNotEmail: true })).found, true);
  assert.deepEqual(dataOf('a').optOuts.map((o) => o.email), ['asha@acme.example']);
  assert.equal(dataOf('a').campaigns[0].recipients[0].name, 'Deleted contact');
  await call('a', 'erasePerson', 'typo@acme.example');
  assert.deepEqual(dataOf('a').contacts.map((c) => c.id), [ravi.id]);
  assert.equal((await call('a', 'erasePerson', 'nobody@x.example')).found, false);
});

test('an export holds everything about the person and nothing about colleagues', async () => {
  await history();
  const e = await call('a', 'exportPerson', 'ASHA@acme.example');
  assert.equal(e.contact.phone, '+91 1');
  assert.deepEqual(e.contact.lists, ['Team']);
  assert.equal(e.permission.source, 'HR');
  assert.equal(e.campaigns.length, 1);
  assert.equal(e.automaticEmails.length, 3 + 2 + 2);
  assert.equal(e.socialPosts.length, 2);
  assert.ok(!/ravi/i.test(JSON.stringify(e)));
  // Another company sees none of it.
  assert.equal((await call('b', 'exportPerson', 'asha@acme.example')).contact, null);
});

test('demo mode follows the same rules', async () => {
  const repo = new LocalStorageMailerRepository(memoryStore());
  const { contacts } = await repo.load();
  const c = contacts.find((x) => x.subscribed);
  await repo.deleteContact(c.id, { doNotEmail: true });
  const [again] = await repo.importContacts([{ ...person('X'), email: c.email }]);
  assert.equal(again.subscribed, false);
});

test("deleting an account deletes its mailer data, files and domain — and only its own", async () => {
  const config = (from) => ({ label: 'HR', provider: 'shared', senderName: 'HR', fromEmail: from, replyToEmail: '', replyToName: '', smtpHost: '', smtpPort: 465, encryption: 'ssl', smtpUsername: '', authEnabled: false, newPassword: '', dkimSelector: '', isDefault: true, sendingEnabled: true });
  await store.saveEmailConfig('a', 'a', config('hr@acme.example'));
  await store.saveEmailConfig('b', 'b', config('hr@bolt.example'));
  await history();
  await call('b', 'saveContact', person('Bina'));
  for (let i = 0; i < 1005; i += 1) supa.files.set(`mailer-social/a/${i}.jpg`, 1);
  supa.files.set('mailer-brands/a/logo.png', 1).set('mailer-brands/b/logo.png', 1);

  supa.listError = { message: 'down' };
  await assert.rejects(deleteAdminAccountAndAssets('a'), /account was left as it is/);
  assert.deepEqual([supa.deleted, supa.authDeleted], [[], []]);

  supa.listError = null;
  await deleteAdminAccountAndAssets('a');
  assert.deepEqual([...docs.keys()].filter((k) => k.startsWith('mailerTenants/a')), []);
  assert.deepEqual([...supa.files.keys()], ['mailer-brands/b/logo.png']);
  assert.deepEqual([...mail.domains.values()].map((d) => d.name), ['bolt.example']);
  assert.deepEqual(supa.authDeleted, ['a']);
  assert.equal(dataOf('b').contacts.length, 1);
});

test('a campaign still sending when the account is deleted does not bring the data back', async () => {
  await store.saveEmailConfig('a', 'a', { label: 'HR', provider: 'shared', senderName: 'HR', fromEmail: 'hr@acme.example', replyToEmail: '', replyToName: '', smtpHost: '', smtpPort: 465, encryption: 'ssl', smtpUsername: '', authEnabled: false, newPassword: '', dkimSelector: '', isDefault: true, sendingEnabled: true });
  mail.domains.forEach((d) => { d.status = 'verified'; });
  const [cfg] = await store.listEmailConfigs('a');
  assert.equal((await store.testEmailConfigConnection('a', 'a', cfg.id)).ok, true);
  assert.equal((await store.sendEmailConfigTestEmail('a', 'a', cfg.id, 'me@acme.example')).ok, true);
  const people = await call('a', 'importContacts', [person('Asha'), person('Ravi')], null);
  const c = await call('a', 'saveCampaign', { kind: 'announcement', name: 'C', eventId: null, templateId: null, subject: 'Hi', preheader: '', body: 'Hello', ctaLabel: '', ctaUrl: '', senderName: '', audience: { listIds: [], contactIds: people.map((p) => p.id) } });
  const sentBefore = mail.sent.length;
  const push = mail.sent.push.bind(mail.sent);
  mail.sent.push = (m) => { if (mail.sent.length === sentBefore) void db.recursiveDelete(db.collection('mailerTenants').doc('a')); return push(m); };
  await live.sendCampaignLive('a', c.id, null, 'https://x.example');
  assert.equal(mail.sent.length, sentBefore + 2);
  assert.equal(docs.has('mailerTenants/a/mailer/data'), false);
});

// --- public posts ---------------------------------------------------------------

test('agreeing to public posts is recorded once, can be withdrawn, and is in the export', async () => {
  const c = await call('a', 'saveContact', person('Asha'));
  assert.ok(!c.publicPostsAgreedAt);
  await call('a', 'setPublicPosts', [c.id, 'nobody'], true);
  const at = dataOf('a').contacts.find((x) => x.id === c.id).publicPostsAgreedAt;
  assert.ok(at);
  assert.equal((await call('a', 'saveContact', person('Asha', { publicPosts: true }), c.id)).publicPostsAgreedAt, at);
  assert.equal((await call('a', 'saveContact', person('Asha'), c.id)).publicPostsAgreedAt, at);
  assert.equal((await call('a', 'exportPerson', c.email)).publicPostsAgreedAt, at);
  assert.equal((await call('a', 'saveContact', person('Asha', { publicPosts: false }), c.id)).publicPostsAgreedAt, null);
  const rows = analyzeContactCsv('Email,Public Posts\nx@a.example,Yes\ny@a.example,No\nz@a.example,\nw@a.example,maybe\n', [], { eventIds: [] }).toImport;
  assert.deepEqual(rows.map((r) => r.publicPosts), [true, false, false, false]);
});

// --- old data ---------------------------------------------------------------------

const NOW = Date.UTC(2026, 11, 27, 6);
const seedOld = (months) => {
  const r = (n) => ({ contactId: n, email: `${n}@acme.example`, name: n, status: 'failed', providerMessageId: 'm', error: `550 ${n}@acme.example`, events: [] });
  const campaign = (id, status, sentAt) => ({ id, name: id, status, sentAt, audience: { contactIds: ['asha'], listIds: [] }, recipients: [r('asha')], subject: '', simulated: false });
  const log = (at) => ({ key: at, kind: 'birthday', contactId: 'asha', contactName: 'Asha', recipientEmail: 'asha@acme.example', occasionDate: at.slice(0, 10), status: 'sent', error: null, at });
  const data = { version: 1, events: [], lists: [], templates: [], retentionMonths: months, optOuts: [{ email: 'gone@acme.example', at: '2020-01-01T00:00:00Z' }],
    contacts: [{ ...person('Asha'), id: 'asha', createdAt: '2020-01-01', updatedAt: '2020-01-01' }],
    campaigns: [campaign('old', 'sent', '2025-12-26T10:00:00.000Z'), campaign('recent', 'sent', '2025-12-27T10:00:00.000Z'), campaign('draft', 'draft', null)],
    automationLog: [log('2025-01-01T05:00:00.000Z'), log('2026-12-01T05:00:00.000Z')] };
  docs.set('mailerTenants/a/mailer/data', { json: JSON.stringify(data) });
  for (const date of ['2025-01-01', '2026-12-01']) docs.set(`mailerTenants/a/announcementLog/${date}`, { date, recipientEmail: 'asha@acme.example' });
  const post = (id, date, targets) => docs.set(`mailerTenants/a/socialPosts/${id}`, { id, date, celebrantIds: ['asha'], celebrantNames: ['Asha'], targets, imageUrl: `${id}.jpg` });
  post('unposted', '2025-01-01', {});
  post('live', '2025-01-02', { linkedin: { status: 'posted', url: 'https://li/1' } });
  post('new', '2026-12-01', {});
};
const cron = () => live.runAutomationsForAllTenants('https://x.example', NOW);

test('the daily job deletes only what is past the limit, for companies with no automations on', async () => {
  seedOld(12);
  await cron();
  const d = dataOf('a');
  const [old, recent] = d.campaigns;
  assert.doesNotMatch(JSON.stringify(old), /asha/i);
  assert.equal(old.recipients.length, 1);
  assert.equal(old.recipients[0].status, 'failed');
  assert.equal(recent.recipients[0].email, 'asha@acme.example');
  assert.deepEqual(d.campaigns[2].audience.contactIds, ['asha']);
  assert.equal(d.automationLog.length, 1);
  assert.equal(d.contacts.length, 1);
  assert.equal(d.optOuts.length, 1);
  assert.equal(d.retentionRanOn, '2026-12-27');
  const left = [...docs.keys()].filter((k) => /announcementLog|socialPosts/.test(k)).map((k) => k.split('/').pop()).sort();
  assert.deepEqual(left, ['2026-12-01', 'live', 'new']);
  assert.deepEqual(removedCards, ['unposted.jpg']);
});

test('accounts that can\'t open the Mailer send nothing, but their old data is still deleted', async () => {
  const { defaultAutomationSettings } = load('lib/mailer/automations');
  const withBirthdays = () => {
    seedOld(12);
    const automations = defaultAutomationSettings();
    automations.rules.birthday.enabled = true;
    docs.set('mailerTenants/a/mailer/data', { json: JSON.stringify({ ...dataOf('a'), automations }) });
  };
  withBirthdays();
  assert.equal((await live.runAutomationsForAllTenants('https://x.example', NOW, async () => false)).tenants, 0);
  assert.equal(dataOf('a').automationLog.length, 1);
  withBirthdays();
  assert.equal((await live.runAutomationsForAllTenants('https://x.example', NOW, async (id) => id === 'a')).tenants, 1);
});

test('no limit chosen: nothing is deleted; short or odd limits are refused; switching off sticks', async () => {
  seedOld(undefined);
  const before = everything();
  await cron();
  assert.equal(everything(), before);
  for (const bad of [1, 6, -12, '12', null]) await assert.rejects(call('a', 'setRetention', bad));
  await call('a', 'setRetention', 36);
  assert.equal(dataOf('a').retentionMonths, 36);
  await call('a', 'setRetention', 0);
  assert.equal(dataOf('a').retentionMonths, 0);
});

test('cutoff: the same day N months earlier, and never a day that does not exist', () => {
  const { retentionCutoff } = load('lib/mailer/privacy');
  assert.equal(retentionCutoff(12, NOW), '2025-12-27');
  assert.equal(retentionCutoff(12, Date.UTC(2028, 1, 29, 6)), '2027-02-28');
  assert.equal(retentionCutoff(0, NOW), null);
  assert.equal(retentionCutoff(5, NOW), null);
});

// --- what OpenAI sees ---------------------------------------------------------------

const TEAM = [{ firstName: 'Alka', lastName: 'Kumari' }, { firstName: 'Grace', lastName: "D'Souza" }, { firstName: 'रोहित', lastName: 'शर्मा' }, { firstName: 'Al', lastName: 'Om' }];
const LEAK = /Alka|Kumari|Grace|Souza|रोहित|शर्मा|acme\.example|98200/i;

test('AI posts: no contact name, address or phone leaves; the answer has them back', async () => {
  const ai = load('lib/mailer/ai-social');
  let sent;
  const copy = await ai.generateCelebrationCopy({ platform: 'email', kind: 'birthday', names: ['Alka Kumari'], years: [], companyName: 'ABC', tone: 'warm', people: TEAM,
    instruction: "alka works with Grace D'Souza and रोहित शर्मा, grace@acme.example or +91 98200 11111", current: 'Dear ALKA KUMARI, thanks. Grace says hi.' },
  async (req) => ((sent = req), JSON.stringify({ subject: 'Happy birthday [[P1_FIRST]]!', preheader: 'For [[p1]]', body: 'Dear [[P1]], from [[P2]] at [[EMAIL1]] / [[PHONE1]]. [[P99]]', ctaLabel: '' })));
  assert.doesNotMatch(JSON.stringify(sent), LEAK);
  assert.equal(copy.subject, 'Happy birthday Alka!');
  assert.equal(copy.preheader, 'For Alka Kumari');
  assert.match(copy.body, /^Dear Alka Kumari, from Grace D'Souza at grace@acme\.example \/ \+91 98200 11111\./);
  assert.doesNotMatch(copy.body, /\[\[/);

  await ai.generateCampaignSocialCopy({ platform: 'linkedin', kind: 'announcement', subject: 'Welcome Grace', message: 'Meet Alka Kumari', headline: 'Grace joins', subline: 'by Alka', companyName: 'ABC', tone: 'warm', instruction: 'mention Kumari', current: 'Grace!', people: TEAM },
    async (req) => ((sent = req), '{"text":"ok"}'));
  assert.doesNotMatch(JSON.stringify(sent), LEAK);
});

test('AI emails: names hidden in the request and the current HTML, and put back safely', async () => {
  const ai = load('lib/mailer/ai-email');
  let sent;
  const people = [...TEAM, { firstName: 'Tom', lastName: '<b>Lee' }];
  const r = await ai.generateEmailFromPrompt({ kind: 'announcement', people, prompt: 'A farewell for Grace and Tom <b>Lee, with grace and warmth. Budget 1,50,000 on 2026-12-31', currentHtml: '<p>Hi Alka Kumari, D&#39;Souza <a href="mailto:grace@acme.example">x</a></p>' },
    async (req) => {
      sent = req;
      const token = req.input.match(/and (\[\[P\d+\]\])/)[1];
      return JSON.stringify({ subject: `Bye ${token}`, preheader: '', html: `<p>Bye ${token}, <a href="mailto:[[EMAIL1]]">write</a></p>` });
    });
  assert.doesNotMatch(sent.input, /Alka|Kumari|Souza|acme\.example|Grace/);
  // An ordinary word that is also somebody's name, and numbers that aren't phones, are left alone.
  assert.match(sent.input, /with grace and warmth\. Budget 1,50,000 on 2026-12-31/);
  assert.equal(r.subject, 'Bye Tom <b>Lee');
  assert.match(r.html, /Tom &lt;b&gt;Lee/);
  assert.match(r.html, /mailto:grace@acme\.example/);
});
