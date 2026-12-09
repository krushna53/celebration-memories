/* eslint-disable @typescript-eslint/no-require-imports */
// Event Mailer — team announcements (birthday / anniversary) for all employees.
// Run with: node --test tests/mailer-announcements.cjs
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
    for (const candidate of [rel, `${rel}.ts`, `${rel}.tsx`]) {
      const f = path.join(root, candidate);
      if (fs.existsSync(f) && fs.statSync(f).isFile()) file = f;
    }
    if (!file) throw new Error(`Cannot resolve ${rel}`);
    if (cache.has(file)) return cache.get(file).exports;
    const m = new Module(file);
    m.filename = file;
    m.paths = Module._nodeModulePaths(path.dirname(file));
    cache.set(file, m);
    const req = m.require.bind(m);
    m.require = (name) => (name === 'server-only' ? {} : name.startsWith('@/') ? load(name.slice(2)) : req(name));
    m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, file);
    return m.exports;
  }
  return load;
}

const load = makeLoader();
const AN = () => load('lib/mailer/announcements');
const AU = () => load('lib/mailer/automations');

function contact(id, extra = {}) {
  return {
    id, firstName: id[0].toUpperCase() + id.slice(1), lastName: 'Test', email: `${id}@x.example`, company: '', phone: '',
    eventIds: [], roles: ['employee'], dateOfBirth: '', joiningDate: '', department: '', subscribed: true, createdAt: '', updatedAt: '', ...extra,
  };
}

function settingsWith(enabled = {}, patch = {}) {
  const s = AU().defaultAutomationSettings();
  for (const [k, v] of Object.entries(enabled)) s.rules[k].enabled = v;
  return { ...s, ...patch };
}

function dataWith(contacts, settings, lists = []) {
  return { version: 1, events: [], contacts, lists, templates: [], campaigns: [], automations: settings, automationLog: [] };
}

// 2026-11-27 is a Friday, 2026-11-29 a Sunday, 2026-11-30 a Monday.
const FRI = '2026-11-27';
const SUN = '2026-11-29';
const MON = '2026-11-30';

test('everyone but the person celebrated gets it; unsubscribed, invalid and non-employees are left out', () => {
  const { planAnnouncements, announcementKey } = AN();
  const contacts = [
    contact('rahul', { dateOfBirth: '1990-11-27' }),
    contact('priya'),
    contact('amit', { roles: ['hr'] }),
    contact('client', { roles: ['client'] }),
    contact('gone', { subscribed: false }),
    contact('broken', { email: 'not-an-email' }),
    contact('dupe', { email: 'priya@x.example' }),
  ];
  const settings = settingsWith({ birthday_announcement: true });
  const groups = planAnnouncements(dataWith(contacts, settings), settings, FRI, new Set(), () => false);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].celebrants.map((c) => c.contact.id), ['rahul']);
  assert.deepEqual(groups[0].recipients.map((c) => c.id).sort(), ['amit', 'priya']);
  // A send key already handled is skipped.
  const again = planAnnouncements(dataWith(contacts, settings), settings, FRI, new Set(), (k) => k === announcementKey('birthday_announcement', FRI, 'priya@x.example', 'rahul'));
  assert.deepEqual(again[0].recipients.map((c) => c.id), ['amit']);
  assert.equal(again[0].alreadySent, 1);
  // Switched off: nothing.
  assert.deepEqual(planAnnouncements(dataWith(contacts, settingsWith()), settingsWith(), FRI, new Set(), () => false), []);
});

test('a specific list can be chosen instead of all employees', () => {
  const { planAnnouncements } = AN();
  const contacts = [contact('rahul', { dateOfBirth: '1990-11-27' }), contact('priya'), contact('vendor', { roles: ['vendor'] })];
  const lists = [{ id: 'L1', name: 'Office', description: '', contactIds: ['vendor', 'rahul'], createdAt: '', updatedAt: '' }];
  const settings = settingsWith({ birthday_announcement: true });
  settings.rules.birthday_announcement.announcement = { ...settings.rules.birthday_announcement.announcement, audience: { type: 'list', listId: 'L1' } };
  const [group] = planAnnouncements(dataWith(contacts, settings, lists), settings, FRI, new Set(), () => false);
  assert.deepEqual(group.recipients.map((c) => c.id), ['vendor']);
});

test('several birthdays on one day make one email; birthday and anniversary stay separate', () => {
  const { planAnnouncements, announcementTokens, defaultAnnouncementSchedule, defaultAnnouncementOptions } = AN();
  const contacts = [
    contact('rahul', { lastName: 'Sharma', dateOfBirth: '1990-11-27', department: 'Engineering' }),
    contact('priya', { lastName: 'Singh', dateOfBirth: '1992-11-27', joiningDate: '2023-11-27', department: 'Design' }),
    contact('amit'),
  ];
  const settings = settingsWith({ birthday_announcement: true, anniversary_announcement: true });
  const groups = planAnnouncements(dataWith(contacts, settings), settings, FRI, new Set(), () => false);
  assert.deepEqual(groups.map((g) => g.kind), ['birthday_announcement', 'anniversary_announcement']);
  const birthday = groups[0];
  assert.deepEqual(birthday.recipients.map((c) => c.id), ['amit']);
  const tokens = announcementTokens(birthday, contacts[2], defaultAnnouncementOptions(), defaultAnnouncementSchedule(), 'HR');
  assert.equal(tokens.celebrant_names, 'Priya Singh & Rahul Sharma');
  assert.equal(tokens.celebrant_first_name, 'Priya & Rahul');
  assert.equal(tokens.department, 'Design & Engineering');
  assert.equal(tokens.years, '');
  // Priya is celebrated in the anniversary one, so Rahul gets that email, not her.
  assert.deepEqual(groups[1].recipients.map((c) => c.id).sort(), ['amit', 'rahul']);
  assert.equal(announcementTokens(groups[1], null, defaultAnnouncementOptions(), defaultAnnouncementSchedule(), '').years, '3');
});

test('Sundays and company holidays: moved to the next working day, or skipped', () => {
  const { planAnnouncements, isWorkingDay, nextWorkingDay, celebrationDaysFor } = AN();
  const contacts = [contact('rahul', { dateOfBirth: '1990-11-29' }), contact('priya', { dateOfBirth: '1991-11-30' }), contact('amit')];
  assert.equal(isWorkingDay(SUN, new Set()), false);
  assert.equal(isWorkingDay(MON, new Set([MON])), false);
  assert.equal(nextWorkingDay(SUN, new Set([MON])), '2026-12-01');
  assert.deepEqual(celebrationDaysFor(MON, new Set(), 'next_working_day'), [SUN, MON]);
  assert.deepEqual(celebrationDaysFor('2026-11-28', new Set(['2026-11-28']), 'next_working_day'), []);

  const next = settingsWith({ birthday_announcement: true });
  assert.deepEqual(planAnnouncements(dataWith(contacts, next), next, SUN, new Set(), () => false), []);
  const monday = planAnnouncements(dataWith(contacts, next), next, MON, new Set(), () => false)[0];
  assert.deepEqual(monday.celebrants.map((c) => [c.contact.id, c.date]), [['rahul', SUN], ['priya', MON]]);

  const skip = settingsWith({ birthday_announcement: true }, { announcementSchedule: { sendAt: '09:30', nonWorkingDay: 'skip', companyName: '' } });
  const onlyMonday = planAnnouncements(dataWith(contacts, skip), skip, MON, new Set(), () => false)[0];
  assert.deepEqual(onlyMonday.celebrants.map((c) => c.contact.id), ['priya']);
  // A holiday on Saturday (with Sunday after it) moves both to Monday.
  const sat = [contact('a', { dateOfBirth: '1990-11-28' }), contact('b')];
  const g = planAnnouncements(dataWith(sat, next), next, MON, new Set(['2026-11-28']), () => false)[0];
  assert.deepEqual(g.celebrants.map((c) => c.date), ['2026-11-28']);
});

test('empty optional details drop their whole line; partly-filled lines are tidied; no {{tokens}} are left', () => {
  const { fillAnnouncement, defaultAnnouncementContent, joinNames } = AN();
  const content = defaultAnnouncementContent('birthday_announcement');
  const base = { celebrant_names: 'Rahul', celebrant_first_name: 'Rahul', department: '', years: '', recipient_first_name: 'Amit', sender_name: 'HR', company_name: '' };
  const none = fillAnnouncement(content, { ...base, celebration_time: '', location: '', meeting_link: '' });
  assert.doesNotMatch(none.body, /Celebration:|Join online:|\{\{/);
  assert.match(none.body, /^Hi Amit,/);
  assert.match(none.body, /Regards,\nHR$/);
  const timeOnly = fillAnnouncement(content, { ...base, celebration_time: '4:30 PM', location: '', meeting_link: '' });
  assert.match(timeOnly.body, /\nCelebration: 4:30 PM\n/);
  const placeOnly = fillAnnouncement(content, { ...base, celebration_time: '', location: 'Cafeteria', meeting_link: 'https://meet.google.com/abc' });
  assert.match(placeOnly.body, /\nCelebration: Cafeteria\nJoin online: https:\/\/meet\.google\.com\/abc\n/);
  assert.equal(none.subject, "It's Rahul's birthday today");
  assert.equal(none.style, 'personal');
  assert.doesNotMatch(none.subject, /\p{Extended_Pictographic}/u);
  assert.equal(joinNames(['A', 'B', 'C']), 'A, B & C');
  // English default text, with "1 year" (not "1 years").
  const { defaultAnnouncementContent: dac } = AN();
  const anniversary = fillAnnouncement(dac('anniversary_announcement'), { ...base, years: '1', celebration_time: '', location: '', meeting_link: '' });
  assert.equal(anniversary.subject, 'Rahul completes 1 year with us today');
  assert.match(anniversary.body, /Today Rahul completes 1 year with us\./);
  assert.doesNotMatch(dac('birthday_announcement').body + dac('anniversary_announcement').body, /\b(Aaj|karein|hamare|saal)\b/);
});

test('rendered announcement: plain letter, clickable meeting link, plain-text version, unsubscribe kept', () => {
  const { announcementEmailFor, planAnnouncements } = AN();
  const { renderEmail } = load('lib/mailer/email-html');
  const { tokenValuesFor } = load('lib/mailer/tokens');
  const settings = settingsWith({ birthday_announcement: true });
  settings.rules.birthday_announcement.announcement = { audience: { type: 'all', listId: null }, celebrationTime: '4:30 PM', location: 'Cafeteria', meetingLink: 'https://meet.google.com/abc-defg' };
  const contacts = [contact('rahul', { lastName: 'Sharma', dateOfBirth: '1990-11-27' }), contact('amit')];
  const [group] = planAnnouncements(dataWith(contacts, settings), settings, FRI, new Set(), () => false);
  const content = announcementEmailFor(settings, group, contacts[1], 'HR Team');
  const r = renderEmail(group.kind, content, tokenValuesFor(contacts[1], null, 'HR Team'), { unsubscribeUrl: 'https://u.example/x' });
  assert.equal(r.subject, "It's Rahul Sharma's birthday today");
  assert.match(r.html, /<a href="https:\/\/meet\.google\.com\/abc-defg" target="_blank"[^>]*>https:\/\/meet\.google\.com\/abc-defg<\/a>/);
  assert.equal((r.html.match(/<a /g) ?? []).length, 2); // the meeting link + unsubscribe
  assert.doesNotMatch(r.html, /<img|<h1|via EveryMoment/);
  assert.match(r.text, /Celebration: 4:30 PM, Cafeteria/);
  assert.match(r.text, /Unsubscribe: https:\/\/u\.example\/x/);
});

test('mock mode: preview first, simulate once — a second run sends nothing; settings are checked', async () => {
  const { LocalStorageMailerRepository, memoryStore, MAILER_STORAGE_KEY } = load('features/mailer/repository/local-storage-repository');
  const store = memoryStore();
  const settings = settingsWith({ birthday_announcement: true });
  store.setItem(MAILER_STORAGE_KEY, JSON.stringify(dataWith([contact('rahul', { dateOfBirth: '1990-11-27' }), contact('priya'), contact('amit')], settings)));
  const repo = new LocalStorageMailerRepository(store);

  const preview = await repo.previewAutomations({ date: FRI });
  assert.equal(preview.workingDay, true);
  assert.deepEqual(preview.announcements.map((a) => [a.kind, a.recipientCount]), [['birthday_announcement', 2]]);
  const first = await repo.runAutomations({ date: FRI });
  const summary = first.entries.find((e) => e.kind === 'birthday_announcement');
  assert.equal(summary.sentCount, 2);
  assert.equal(summary.status, 'simulated');
  const second = await repo.runAutomations({ date: FRI });
  assert.equal(second.entries.filter((e) => e.kind === 'birthday_announcement').length, 0);
  assert.equal((await repo.previewAutomations({ date: FRI })).announcements[0].alreadySent, 2);
  // A holiday (passed in by the page) moves it.
  const holiday = await repo.previewAutomations({ date: '2026-12-04', holidays: ['2026-12-04'] });
  assert.equal(holiday.workingDay, false);
  assert.match(holiday.note, /next working day/);

  const bad = structuredClone(settings);
  bad.rules.birthday_announcement.announcement.meetingLink = 'javascript:alert(1)';
  await assert.rejects(repo.saveAutomationSettings(bad), /must start with https/);
  bad.rules.birthday_announcement.announcement = { ...bad.rules.birthday_announcement.announcement, meetingLink: '', audience: { type: 'list', listId: 'nope' } };
  await assert.rejects(repo.saveAutomationSettings(bad), /pick the list/);
  const good = structuredClone(settings);
  good.announcementSchedule = { sendAt: '10:00', nonWorkingDay: 'skip', companyName: '  ABC  ' };
  const saved = await repo.saveAutomationSettings(good);
  assert.deepEqual(saved.announcementSchedule, { sendAt: '10:00', nonWorkingDay: 'skip', companyName: 'ABC' });
  // Older saved settings (no announcement rules) still read back with defaults.
  const old = AU().automationSettingsOf({ automations: { rules: { birthday: { enabled: true, content: {} } }, senderId: null, senderName: '' } });
  assert.equal(old.rules.birthday_announcement.enabled, false);
  assert.equal(old.announcementSchedule.sendAt, '09:30');
});

// --- live mode: Firestore send log + Resend batch ---------------------------

function fakeFirestore() {
  const docs = new Map();
  const snap = (p, data) => ({ id: p.split('/').pop(), exists: data !== undefined, data: () => (data ? structuredClone(data) : undefined), get: (f) => data?.[f] });
  function docRef(p) {
    return { path: p, id: p.split('/').pop(), get: async () => snap(p, docs.get(p)), collection: (n) => collRef(`${p}/${n}`) };
  }
  function query(p, filters) {
    return {
      where: (f, op, v) => query(p, [...filters, [f, v]]),
      get: async () => ({
        docs: [...docs.entries()]
          .filter(([k]) => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/'))
          .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
          .map(([k, d]) => snap(k, d)),
      }),
    };
  }
  function collRef(p) {
    return { ...query(p, []), doc: (id) => docRef(`${p}/${id}`) };
  }
  const db = {
    collection: (n) => collRef(n),
    batch() {
      const ops = [];
      return {
        update: (ref, d) => ops.push([ref.path, d]),
        commit: async () => {
          for (const [p, d] of ops) docs.set(p, { ...docs.get(p), ...structuredClone(d) });
        },
      };
    },
    async runTransaction(fn) {
      const ops = [];
      const tx = { getAll: async (...refs) => Promise.all(refs.map((r) => r.get())), set: (ref, d) => ops.push([ref.path, d]) };
      const result = await fn(tx);
      for (const [p, d] of ops) docs.set(p, structuredClone(d));
      return result;
    },
  };
  return { db, docs };
}

function loadLive(fake, holidays = []) {
  const loadL = makeLoader({
    'services/mailer-firestore': {
      mailerFirestore: () => fake.db,
      mailerTenantDoc: (id) => fake.db.collection('mailerTenants').doc(id),
      MailerFirestoreSetupError: class extends Error {},
    },
    'services/company-holidays': { companyHolidayDays: async () => holidays },
    'services/mailer/unsubscribe-token': { createUnsubscribeToken: (t, c) => `tok-${c}` },
  });
  return { live: loadL('services/mailer/live-announcements'), EmailDeliveryError: loadL('services/mailer-email-config/transport').EmailDeliveryError };
}

function fakeTransport(EmailDeliveryError, failTimes = 0) {
  const calls = [];
  let failures = failTimes;
  return {
    calls,
    transport: {
      batchLimit: 100,
      async sendBatch(emails, options) {
        calls.push({ emails, options });
        if (failures > 0) {
          failures -= 1;
          throw new EmailDeliveryError({ kind: 'rate_limited', message: 'Too many requests', responseCode: 429, retryable: true });
        }
        return { messageIds: emails.map((_, i) => `id-${calls.length}-${i}`) };
      },
      async send() {
        throw new Error('single send not expected');
      },
      async verify() {},
      close() {},
    },
  };
}

function depsFor(data, transport) {
  let current = structuredClone(data);
  return {
    get data() {
      return current;
    },
    readData: async () => structuredClone(current),
    updateData: async (_t, mutate) => {
      mutate(current);
    },
    resolveSender: async () => ({ id: 'cfg', fromEmail: 'hr@co.example', senderName: 'HR', replyToEmail: '', replyToName: '' }),
    openTransport: async () => ({ transport }),
    brandFor: () => null,
  };
}

test('live: everyone gets their own email via the batch API in chunks of 100, retried when busy — and never twice', async () => {
  const fake = fakeFirestore();
  const { live, EmailDeliveryError } = loadLive(fake);
  const staff = Array.from({ length: 205 }, (_, i) => contact(`e${i}`));
  const data = dataWith([contact('rahul', { dateOfBirth: '1990-11-27' }), ...staff], settingsWith({ birthday_announcement: true }));
  const { calls, transport } = fakeTransport(EmailDeliveryError, 1);
  const deps = depsFor(data, transport);

  const entries = await live.runAnnouncementsLive(deps, 'tenant', FRI, 'https://app.example');
  // 205 people → batches of 100, 100, 5; the first was refused once (429) and retried with the same idempotency key.
  assert.deepEqual(calls.map((c) => c.emails.length), [100, 100, 100, 5]);
  assert.equal(calls[0].options.idempotencyKey, calls[1].options.idempotencyKey);
  assert.notEqual(calls[1].options.idempotencyKey, calls[2].options.idempotencyKey);
  // One "to" per email, never the celebrant, plain text included, unsubscribe header set.
  const all = calls.slice(1).flatMap((c) => c.emails);
  assert.equal(new Set(all.map((e) => e.to)).size, 205);
  assert.ok(all.every((e) => typeof e.to === 'string' && !e.to.includes(',') && e.to !== 'rahul@x.example'));
  assert.ok(all.every((e) => e.text.length > 0 && e.headers['List-Unsubscribe'].startsWith('<https://app.example/mailer/unsubscribe')));
  assert.equal(entries[0].sentCount, 205);
  assert.equal(deps.data.automationLog[0].key, `birthday_announcement:${FRI}:summary`);
  const logDocs = [...fake.docs.values()].filter((d) => d.automationType);
  assert.equal(logDocs.length, 205);
  assert.ok(logDocs.every((d) => d.status === 'sent' && d.messageId && d.date === FRI && d.celebrantIds[0] === 'rahul'));

  // Running again the same day (job twice, or Run now) sends nothing.
  const again = await live.runAnnouncementsLive(deps, 'tenant', FRI, 'https://app.example');
  assert.equal(again.length, 0);
  assert.equal(calls.length, 4);
  // The preview knows they're done.
  const preview = await live.previewAnnouncementsLive(deps.data, 'tenant', FRI);
  assert.equal(preview.announcements[0].recipientCount, 0);
  assert.equal(preview.announcements[0].alreadySent, 205);
});

test('live: a failed batch is logged as failed and retried on the next run', async () => {
  const fake = fakeFirestore();
  const { live, EmailDeliveryError } = loadLive(fake);
  const data = dataWith([contact('rahul', { dateOfBirth: '1990-11-27' }), contact('priya'), contact('amit')], settingsWith({ birthday_announcement: true }));
  const broken = {
    batchLimit: 100,
    async sendBatch() {
      throw new EmailDeliveryError({ kind: 'sender_rejected', message: 'Resend refused the From address.', responseCode: 403, retryable: false });
    },
    async send() {},
    async verify() {},
    close() {},
  };
  const deps = depsFor(data, broken);
  const [entry] = await live.runAnnouncementsLive(deps, 'tenant', FRI, 'https://app.example');
  assert.equal(entry.status, 'failed');
  assert.equal(entry.failedCount, 2);
  assert.match(entry.error, /refused the From address/);

  const { calls, transport } = fakeTransport(EmailDeliveryError);
  const fixed = { ...deps, openTransport: async () => ({ transport }) };
  const [retry] = await live.runAnnouncementsLive(fixed, 'tenant', FRI, 'https://app.example');
  assert.equal(calls[0].emails.length, 2);
  assert.equal(retry.sentCount, 2);
  assert.equal(retry.failedCount, 0);
  assert.equal(retry.status, 'sent');
});

test('live: holidays from the Holiday Calendar move announcements to the next working day', async () => {
  const fake = fakeFirestore();
  const { live, EmailDeliveryError } = loadLive(fake, [FRI]);
  const data = dataWith([contact('rahul', { dateOfBirth: '1990-11-27' }), contact('amit')], settingsWith({ birthday_announcement: true }));
  const { calls, transport } = fakeTransport(EmailDeliveryError);
  const deps = depsFor(data, transport);
  assert.deepEqual(await live.runAnnouncementsLive(deps, 'tenant', FRI, 'https://app.example'), []);
  // Saturday is a working day here; Friday (holiday) moves to it.
  const [sat] = await live.runAnnouncementsLive(deps, 'tenant', '2026-11-28', 'https://app.example');
  assert.equal(sat.sentCount, 1);
  assert.equal(calls.length, 1);
});

test('someone added later the same day: people already told get one more email about just them', async () => {
  const { planAnnouncements } = AN();
  const { LocalStorageMailerRepository, memoryStore, MAILER_STORAGE_KEY } = load('features/mailer/repository/local-storage-repository');
  const store = memoryStore();
  const settings = settingsWith({ birthday_announcement: true });
  const people = [contact('alka', { dateOfBirth: '1990-11-30' }), contact('nikita', { dateOfBirth: '1991-11-30' }), contact('harshal'), contact('vinod')];
  store.setItem(MAILER_STORAGE_KEY, JSON.stringify(dataWith(people, settings)));
  const repo = new LocalStorageMailerRepository(store);

  // Morning: Alka & Nikita's birthday — Harshal and Vinod are told.
  const morning = await repo.runAutomations({ date: MON });
  assert.equal(morning.entries.find((e) => e.kind === 'birthday_announcement').sentCount, 2);

  // Later: Vinod's birthday is added. Harshal hears about Vinod only; Alka and Nikita
  // (no longer celebrating in this test) hear about Vinod; Vinod gets nothing about himself.
  const data = JSON.parse(store.getItem(MAILER_STORAGE_KEY));
  data.contacts.find((c) => c.id === 'vinod').dateOfBirth = '1993-11-30';
  store.setItem(MAILER_STORAGE_KEY, JSON.stringify(data));
  const sent = new Set(JSON.parse(store.getItem(MAILER_STORAGE_KEY)).announcementSent);
  const groups = planAnnouncements(data, settings, MON, new Set(), (k) => sent.has(k));
  assert.deepEqual(
    groups.map((g) => [g.celebrants.map((c) => c.contact.id).join('+'), g.recipients.map((c) => c.id).join('+')]),
    [['vinod', 'harshal']],
  );
  const preview = await repo.previewAutomations({ date: MON });
  assert.deepEqual(preview.announcements.map((a) => [a.recipientCount, a.alreadySent, a.celebrants.length]), [[1, 0, 3]]);
  const later = await repo.runAutomations({ date: MON });
  const summary = later.entries.find((e) => e.kind === 'birthday_announcement');
  assert.equal(summary.sentCount, 3); // 2 in the morning + Harshal now
  // Nothing more after that.
  assert.equal((await repo.previewAutomations({ date: MON })).announcements[0].recipientCount, 0);
});

test('live: a late addition reaches people already told, with only the new name in the email', async () => {
  const fake = fakeFirestore();
  const { live, EmailDeliveryError } = loadLive(fake);
  const people = [contact('alka', { lastName: 'Kumari', dateOfBirth: '1990-11-27' }), contact('harshal'), contact('vinod', { lastName: 'Kh' })];
  const data = dataWith(people, settingsWith({ birthday_announcement: true }));
  const { calls, transport } = fakeTransport(EmailDeliveryError);
  const deps = depsFor(data, transport);
  await live.runAnnouncementsLive(deps, 'tenant', FRI, 'https://app.example');
  assert.deepEqual(calls[0].emails.map((e) => e.to).sort(), ['harshal@x.example', 'vinod@x.example']);
  assert.match(calls[0].emails[0].subject, /Alka Kumari/);

  deps.data.contacts.find((c) => c.id === 'vinod').dateOfBirth = '1993-11-27';
  const [entry] = await live.runAnnouncementsLive(deps, 'tenant', FRI, 'https://app.example');
  assert.deepEqual(calls[1].emails.map((e) => e.to), ['harshal@x.example']);
  assert.equal(calls[1].emails[0].subject, "It's Vinod Kh's birthday today");
  assert.equal(entry.sentCount, 3);
  assert.equal(entry.contactName, 'Alka Kumari & Vinod Kh');
  assert.deepEqual(await live.runAnnouncementsLive(deps, 'tenant', FRI, 'https://app.example'), []);
});
