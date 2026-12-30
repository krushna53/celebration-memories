/* eslint-disable @typescript-eslint/no-require-imports */
// Corporate Event Mailer (mock mode) — run with: node --test tests/mailer.cjs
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

const { isValidEmail, normalizeEmail } = load('lib/mailer/email');
const { analyzeContactCsv } = load('lib/mailer/csv-import');
const { renderTokens, tokenValuesFor, unknownTokens, formatMailerDate } = load('lib/mailer/tokens');
const { renderEmail, safeHttpUrl } = load('lib/mailer/email-html');
const { simulateSend } = load('lib/mailer/simulate');
const { campaignStats } = load('lib/mailer/stats');
const { resolveAudience } = load('lib/mailer/audience');
const { seededRandom, createDemoData } = load('lib/mailer/seed');
const { LocalStorageMailerRepository, memoryStore, MAILER_STORAGE_KEY } = load('features/mailer/repository/local-storage-repository');

test('email validation accepts normal addresses and rejects broken ones', () => {
  for (const ok of ['a@b.co', 'priya.sharma@acme.example', 'x+tag@mail.co.in', ' Mixed@Case.COM ']) assert.equal(isValidEmail(ok), true, ok);
  for (const bad of ['', 'plain', 'a@b', 'a@@b.com', 'a b@c.com', '.a@b.com', 'a..b@c.com', 'a@-b.com', 'a@b.c']) assert.equal(isValidEmail(bad), false, bad);
  assert.equal(normalizeEmail('  Priya@ACME.example '), 'priya@acme.example');
});

test('CSV import maps loose headers, splits names and reports every problem row', () => {
  const csv = '﻿Full Name,E-mail,Organisation,Mobile\n' +
    'Asha Patel,asha@new.example,New Co,123\n' +
    'Bad Row,not-an-email,,\n' +
    'No Email,,,\n' +
    'Asha Again,ASHA@new.example,,\n' +
    'Existing,priya@acme.example,,\n';
  const r = analyzeContactCsv(csv, ['Priya@acme.example'], { eventIds: ['ev1'] });
  assert.equal(r.fatalError, null);
  assert.equal(r.totalRows, 5);
  assert.deepEqual(r.counts, { imported: 1, invalid_email: 1, missing_email: 1, duplicate_in_file: 1, duplicate_existing: 1 });
  assert.deepEqual(r.toImport, [{ firstName: 'Asha', lastName: 'Patel', email: 'asha@new.example', company: 'New Co', phone: '123', eventIds: ['ev1'], roles: [], dateOfBirth: '', joiningDate: '', department: '', subscribed: true, publicPosts: false }]);
  // A Department / Team column is picked up too.
  assert.equal(analyzeContactCsv('Email,Department\nd@x.example,Engineering\n', [], { eventIds: [] }).toImport[0].department, 'Engineering');
  assert.deepEqual(r.rows.map((x) => x.line), [2, 3, 4, 5, 6]);
  assert.match(analyzeContactCsv('Name,Phone\nA,1\n', [], { eventIds: [] }).fatalError, /No email column/);
  // Roles: several per cell, any case, unknown ones dropped, kept in display order.
  const withRoles = analyzeContactCsv('Email,Roles\nr@x.example,"subscriber; EMPLOYEE, Wizard | employee"\n', [], { eventIds: [] });
  assert.deepEqual(withRoles.toImport[0].roles, ['employee', 'subscriber']);
});

test('CSV import reads a Photo URL column: https links only, the contact comes in either way', async () => {
  const csv = 'Email,Photo URL\na@x.example,https://cdn.example/a.jpg\nb@x.example,http://cdn.example/b.jpg\nc@x.example,\nd@x.example,https://u:p@cdn.example/d.jpg\n';
  const r = analyzeContactCsv(csv, [], { eventIds: [] });
  assert.equal(r.toImport.length, 4);
  assert.ok(r.toImport.every((c) => !('photoUrl' in c)));
  assert.deepEqual(r.photos, [{ line: 2, email: 'a@x.example', url: 'https://cdn.example/a.jpg' }]);
  assert.deepEqual(r.badPhotos.map((p) => p.line), [3, 5]);
  for (const header of ['Photo', 'image_url', 'Avatar', 'Profile Photo']) {
    assert.equal(analyzeContactCsv(`Email,${header}\na@x.example,https://cdn.example/a.png\n`, [], { eventIds: [] }).photos.length, 1, header);
  }
  // mock mode keeps the link as the photo
  const repo = new LocalStorageMailerRepository(memoryStore(), () => Date.UTC(2026, 10, 16));
  const [contact] = await repo.importContacts(r.toImport.slice(0, 1));
  assert.equal((await repo.importContactPhoto(contact.id, 'https://cdn.example/a.jpg')).photoUrl, 'https://cdn.example/a.jpg');
  await assert.rejects(repo.importContactPhoto(contact.id, 'http://cdn.example/a.jpg'), /https/);
});

test('exportContactsCsv: imports back unchanged and defuses formulas', () => {
  const { exportContactsCsv } = load('lib/mailer/csv-import');
  const contacts = [
    { firstName: 'Alka', lastName: 'Kumari', email: 'alka@x.example', company: 'Acme, Inc', phone: '+91 98200 11111', eventIds: [], roles: ['hr', 'employee'], dateOfBirth: '1998-03-12', joiningDate: '2023-07-01', department: 'People', subscribed: true, publicPostsAgreedAt: '2026-01-01T00:00:00Z' },
    { firstName: 'Ravi "R"', lastName: '', email: 'ravi@x.example', company: '', phone: '', eventIds: [], roles: [], dateOfBirth: '', joiningDate: '', department: '', subscribed: true },
  ];
  const csv = exportContactsCsv(contacts);
  assert.match(csv.split('\n')[0], /^First Name,Last Name,Email,Phone,Roles,Date of Birth,Joining Date,Department,Subscribed/);
  // No Company column any more — the company is the Company Profile, not a contact field.
  assert.deepEqual(analyzeContactCsv(csv, [], { eventIds: [] }).toImport, contacts.map(({ publicPostsAgreedAt, ...c }) => ({ ...c, company: '', publicPosts: Boolean(publicPostsAgreedAt) })));
  const evil = exportContactsCsv([{ ...contacts[1], firstName: '=HYPERLINK("x")', department: '-cmd', phone: '-5' }]);
  assert.match(evil, /'=HYPERLINK/);
  assert.match(evil, /'-cmd/);
  assert.match(evil, /,-5,/);
});

test('tokens personalise text, fall back politely and flag unknown tokens', () => {
  const event = { id: 'e', name: 'Annual Day', date: '2026-12-12', venue: 'Mumbai' };
  // The company comes from Company Profile, not the contact ({{company}} is the old spelling of {{company_name}}).
  const values = tokenValuesFor({ firstName: 'Priya', lastName: 'Sharma', email: 'p@x.example', company: 'Old Co' }, event, 'Team Acme', { name: 'Acme', address: 'BKC, Mumbai' });
  assert.equal(renderTokens('Hi {{first_name}} of {{ company }} — {{event_name}} on {{event_date}} {{oops}}', values),
    'Hi Priya of Acme — Annual Day on 12 December 2026 {{oops}}');
  assert.equal(renderTokens('{{company_name}}, {{company_address}}', values), 'Acme, BKC, Mumbai');
  assert.equal(renderTokens('{{company_name}}', tokenValuesFor(null, null, '')), '');
  assert.deepEqual(unknownTokens('{{company}} {{company_name}} {{company_address}}'), []);
  assert.equal(tokenValuesFor({ firstName: '', lastName: '', email: 'x@y.example', company: '' }, null, '').first_name, 'friend');
  assert.deepEqual(unknownTokens('{{first_name}} {{firstname}} {{Oops}}'), ['firstname', 'oops']);
  assert.equal(formatMailerDate('2027-01-01'), '1 January 2027');
});

test('rendered email escapes names and body, and only links http(s) buttons', () => {
  const values = tokenValuesFor({ firstName: '<script>x</script>', lastName: '', email: 'a@b.example', company: '' }, null, 'Team');
  const content = { subject: 'Hi {{first_name}}', preheader: '', body: 'Line 1\nLine 2\n\nPara <b>2</b>', ctaLabel: 'Go', ctaUrl: 'javascript:alert(1)' };
  const { html, subject } = renderEmail('diwali', content, values);
  assert.equal(subject, 'Hi <script>x</script>');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('Line 1<br>Line 2'));
  assert.ok(html.includes('Para &lt;b&gt;2&lt;/b&gt;'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(renderEmail('invitation', { ...content, ctaUrl: 'https://everymoment.in/rsvp' }, values).html.includes('href="https://everymoment.in/rsvp"'));
  assert.equal(safeHttpUrl('ftp://x'), null);
  assert.ok(html.includes('name="viewport"') && html.includes('@media (max-width: 620px)'));
});

test('send simulation forces demo outcomes, gives ids to accepted mail and is reproducible', () => {
  const people = [
    { contactId: '1', email: 'bounce.me@x.example', name: 'B' },
    { contactId: '2', email: 'will.fail@x.example', name: 'F' },
    { contactId: '3', email: 'old@company.invalid', name: 'I' },
    ...Array.from({ length: 200 }, (_, i) => ({ contactId: `p${i}`, email: `p${i}@x.example`, name: `P${i}` })),
  ];
  const a = simulateSend(people, { random: seededRandom(7), now: 0 });
  const b = simulateSend(people, { random: seededRandom(7), now: 0 });
  assert.deepEqual(a, b);
  assert.equal(a[0].status, 'bounced');
  assert.equal(a[1].status, 'failed');
  assert.equal(a[1].providerMessageId, null);
  assert.equal(a[2].status, 'bounced');
  for (const r of a) {
    if (r.status !== 'failed') assert.match(r.providerMessageId, /^<sim-[0-9a-z]+-[0-9a-z]+@mock\.everymoment\.local>$/);
    assert.equal(r.events.at(-1).type, r.status);
  }
  assert.equal(new Set(a.filter((r) => r.providerMessageId).map((r) => r.providerMessageId)).size, a.filter((r) => r.providerMessageId).length);
  const s = campaignStats(a);
  assert.equal(s.recipients, 203);
  assert.equal(s.sent + s.failed, 203);
  assert.equal(s.delivered + s.bounced, s.sent);
  assert.ok(s.clicked > 30 && s.clicked < s.delivered);
  assert.ok(s.deliveryRate > 0.85 && s.deliveryRate < 1);
});

test('audience resolution merges lists, skips unsubscribed and duplicate emails', () => {
  const c = (id, email, subscribed = true) => ({ id, email, subscribed, firstName: '', lastName: '', company: '', phone: '', eventIds: [] });
  const contacts = [c('a', 'a@x.example'), c('b', 'b@x.example', false), c('c', 'a@x.example'), c('d', 'd@x.example')];
  const lists = [{ id: 'L', contactIds: ['a', 'b', 'c'] }];
  const r = resolveAudience({ contactIds: ['d', 'a', 'gone'], listIds: ['L'] }, contacts, lists);
  assert.deepEqual(r.recipients.map((x) => x.id), ['d', 'a']);
  assert.deepEqual(r.unsubscribed.map((x) => x.id), ['b']);
  assert.equal(r.duplicates, 1);
});

test('demo data is consistent and its sent campaign has simulated results', () => {
  const d = createDemoData({ now: Date.UTC(2026, 10, 16) });
  const emails = d.contacts.map((x) => x.email);
  assert.equal(new Set(emails).size, emails.length);
  assert.ok(emails.every(isValidEmail));
  assert.ok(emails.every((e) => /\.(example|invalid)$/.test(e)));
  const ids = new Set(d.contacts.map((x) => x.id));
  assert.ok(d.lists.every((l) => l.contactIds.every((id) => ids.has(id))));
  const sent = d.campaigns.find((x) => x.status === 'sent');
  assert.equal(sent.simulated, true);
  assert.ok(sent.recipients.length > 0);
  assert.equal(d.templates.filter((t) => t.builtIn).length, 4);
});

test('LocalStorage repository: seeds, validates, de-duplicates, sends and resets', async () => {
  const store = memoryStore();
  const repo = new LocalStorageMailerRepository(store, () => Date.UTC(2026, 10, 16));
  const data = await repo.load();
  assert.ok(store.getItem(MAILER_STORAGE_KEY));
  const n = data.contacts.length;

  assert.ok(data.contacts.every((c) => Array.isArray(c.roles)));
  const base = { firstName: 'New', lastName: 'Person', company: '', phone: '', eventIds: ['demo-event-annual-day', 'not-real'], roles: ['subscriber', 'bogus', 'manager', 'manager'], subscribed: true };
  const created = await repo.saveContact({ ...base, email: ' New@Person.example ' });
  assert.equal(created.email, 'new@person.example');
  assert.deepEqual(created.eventIds, ['demo-event-annual-day']);
  assert.deepEqual(created.roles, ['manager', 'subscriber']);
  await assert.rejects(repo.saveContact({ ...base, email: 'NEW@person.example' }), /already a contact/);
  await assert.rejects(repo.saveContact({ ...base, email: 'nope' }), /isn't a valid email/);
  await repo.saveContact({ ...base, firstName: 'Renamed', email: 'new@person.example' }, created.id);

  const list = await repo.saveList({ name: 'Imported', description: '', contactIds: [] });
  const imported = await repo.importContacts([
    { ...base, email: 'imp1@x.example' },
    { ...base, email: 'new@person.example' }, // became a duplicate meanwhile — skipped
  ], list.id);
  assert.equal(imported.length, 1);
  assert.equal((await repo.load()).lists.find((l) => l.id === list.id).contactIds.length, 1);

  const campaign = await repo.saveCampaign({
    name: 'Invite', kind: 'invitation', templateId: null, senderName: 'Team', eventId: null,
    audience: { contactIds: [created.id], listIds: [list.id] },
    subject: 'Hi', preheader: '', body: 'Come!', ctaLabel: '', ctaUrl: '',
  });
  await assert.rejects(repo.sendCampaign(campaign.id), /Pick the event/);
  await repo.saveCampaign({ ...campaign, eventId: 'demo-event-annual-day' }, campaign.id);
  const sent = await repo.sendCampaign(campaign.id);
  assert.equal(sent.status, 'sent');
  assert.equal(sent.simulated, true);
  assert.equal(sent.recipients.length, 2);
  await assert.rejects(repo.sendCampaign(campaign.id), /already been sent/);
  await assert.rejects(repo.saveCampaign({ ...campaign, name: 'x' }, campaign.id), /can't be edited/);

  // Deleting a contact keeps the sent campaign's recipient snapshot.
  await repo.deleteContact(created.id);
  const after = await repo.load();
  assert.equal(after.contacts.length, n + 1);
  assert.equal(after.campaigns.find((c) => c.id === campaign.id).recipients.length, 2);

  await assert.rejects(repo.deleteTemplate(after.templates.find((t) => t.builtIn).id), /can't be deleted/);

  store.setItem(MAILER_STORAGE_KEY, '{broken');
  const origWarn = console.warn; console.warn = () => {};
  assert.equal((await repo.load()).contacts.length, n);
  console.warn = origWarn;

  await repo.resetDemoData();
  assert.equal((await repo.load()).contacts.length, n);
});

test('contacts saved before roles existed load with an empty roles list', async () => {
  const store = memoryStore();
  const old = createDemoData({ now: Date.UTC(2026, 10, 16) });
  for (const c of old.contacts) delete c.roles;
  store.setItem(MAILER_STORAGE_KEY, JSON.stringify(old));
  const loaded = await new LocalStorageMailerRepository(store).load();
  assert.equal(loaded.contacts.length, old.contacts.length);
  assert.ok(loaded.contacts.every((c) => Array.isArray(c.roles) && c.roles.length === 0));
});

const { cleanBrandInput, normalizeHex, brandOf, readableTextOn, DEFAULT_PRIMARY_COLOR } = load('lib/mailer/brand');

test('brand colors: HEX codes are normalised and bad ones rejected', () => {
  assert.equal(normalizeHex('#2563eb'), '#2563EB');
  assert.equal(normalizeHex('f59e0b'), '#F59E0B');
  assert.equal(normalizeHex('#fa0'), '#FFAA00');
  for (const bad of ['', '#12345', '#GGGGGG', 'red', '#1234567', null, 42]) assert.equal(normalizeHex(bad), null, String(bad));
  assert.match(cleanBrandInput({ primaryColor: 'nope', secondaryColor: '#000000' }).error, /Primary color/);
  assert.match(cleanBrandInput({ primaryColor: '#000000', secondaryColor: '#12' }).error, /Secondary color/);
  assert.equal(readableTextOn('#FFFFFF'), '#111111');
  assert.equal(readableTextOn('#1E2A4A'), '#FFFFFF');
});

test('brand logo: only the converted PNG or an https URL is accepted', () => {
  const ok = (logoUrl) => cleanBrandInput({ logoUrl, primaryColor: '#FF6B57', secondaryColor: '#1E2A4A' });
  assert.equal(ok(null).ok, true);
  assert.equal(ok('data:image/png;base64,iVBORw0KGgo=').ok, true);
  assert.equal(ok('https://cdn.example/logo.png').ok, true);
  for (const bad of ['data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', 'http://plain.example/logo.png', 'data:image/png;base64,"><script>']) {
    assert.equal(ok(bad).ok, false, bad);
  }
});

test('emails use the saved brand: logo in the header, primary on button and links, secondary on the heading', () => {
  const content = { subject: 'Hello', preheader: '', body: 'Hi', ctaLabel: 'RSVP', ctaUrl: 'https://x.example' };
  const plain = renderEmail('diwali', content, {});
  assert.doesNotMatch(plain.html, /<img/);
  assert.match(plain.html, /background:#5b1a1a/);
  const brand = { logoUrl: 'https://cdn.example/l.png', primaryColor: '#2563EB', secondaryColor: '#F59E0B' };
  const html = renderEmail('diwali', content, { sender_name: 'Acme' }, { brand, unsubscribeUrl: 'https://u.example/x' }).html;
  assert.match(html, /<img src="https:\/\/cdn\.example\/l\.png" alt="Acme"/);
  assert.match(html, /<td style="border-radius:999px;background:#2563EB;">/);
  assert.match(html, /color:#F59E0B;">Hello<\/h1>/);
  assert.match(html, /style="color:#2563EB;">Unsubscribe/);
  assert.doesNotMatch(html, /background:#5b1a1a/);
  // A logo URL that isn't https never becomes an image.
  assert.doesNotMatch(renderEmail('diwali', content, {}, { brand: { ...brand, logoUrl: 'javascript:x' } }).html, /<img/);
});

test('{{logo}} puts the brand logo where it is typed; the header logo is a separate switch', () => {
  const brand = { logoUrl: 'https://cdn.example/l.png', primaryColor: '#2563EB', secondaryColor: '#F59E0B' };
  const content = { subject: 'Hi', preheader: '', body: 'Dear {{first_name}},\n\n{{logo}}\n\nThanks from {{ LOGO }} team', ctaLabel: '', ctaUrl: '' };
  const imgs = (html) => (html.match(/<img /g) ?? []).length;
  const r = renderEmail('diwali', content, { first_name: 'Priya', sender_name: 'Acme' }, { brand, headerLogo: false });
  assert.equal(imgs(r.html), 2);
  assert.match(r.html, /<div style="margin:0 0 16px;text-align:center;"><img src="https:\/\/cdn\.example\/l\.png"[^>]*height="56"/);
  assert.match(r.html, /Thanks from <img [^>]*height="28"[^>]*> team<\/p>/);
  assert.doesNotMatch(r.text, /logo|\u0000/i);
  assert.equal(imgs(renderEmail('diwali', content, {}, { brand }).html), 3);
  // No logo saved: the token simply disappears.
  const none = renderEmail('diwali', content, {}, {}).html;
  assert.equal(imgs(none), 0);
  assert.doesNotMatch(none, /\{\{\s*logo/i);
  // A contact field can't fake the logo.
  assert.equal(imgs(renderEmail('diwali', { ...content, body: '{{first_name}}' }, { first_name: '\u0000LOGO\u0000 {{logo}}' }, { brand, headerLogo: false }).html), 0);
  assert.deepEqual(unknownTokens('{{logo}} {{first_name}}'), []);
});

test('LocalStorage repository: brand settings save, reload and are cleared by Reset demo data', async () => {
  const store = memoryStore();
  const repo = new LocalStorageMailerRepository(store);
  assert.equal(brandOf(await repo.load()), null);
  await assert.rejects(repo.saveBrandSettings({ logoUrl: null, primaryColor: '#XYZ', secondaryColor: '#000' }), /Primary color/);
  const logoUrl = await repo.uploadLogo(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
  assert.equal(logoUrl, 'data:image/png;base64,iVBORw==');
  await assert.rejects(repo.uploadLogo(new Blob(['<svg/>'], { type: 'image/svg+xml' })), /couldn't be prepared/);
  const saved = await repo.saveBrandSettings({ logoUrl, primaryColor: '#2563eb', secondaryColor: 'f59e0b' });
  assert.equal(saved.primaryColor, '#2563EB');
  assert.equal(saved.secondaryColor, '#F59E0B');
  const again = new LocalStorageMailerRepository(store);
  assert.deepEqual(brandOf(await again.load()), saved);
  await again.resetDemoData();
  assert.equal(brandOf(await again.load()), null);
  assert.equal(DEFAULT_PRIMARY_COLOR, '#FF6B57');
});

test('campaigns keep a "show logo" choice — on by default, off when unticked, kept for older campaigns', async () => {
  const repo = new LocalStorageMailerRepository(memoryStore());
  const base = { name: 'Logo test', kind: 'announcement', templateId: null, senderName: '', eventId: null, audience: { contactIds: [], listIds: [] }, subject: 'S', preheader: '', body: 'B', ctaLabel: '', ctaUrl: '' };
  assert.equal((await repo.saveCampaign(base)).showLogo, true);
  const off = await repo.saveCampaign({ ...base, showLogo: false });
  assert.equal(off.showLogo, false);
  assert.equal((await repo.saveCampaign({ ...base, showLogo: true }, off.id)).showLogo, true);
});

const { sanitizeEmailHtml, splitEmailDocument, joinEmailDocument, htmlToText } = load('lib/mailer/html-email');
const { starterEmailHtml } = load('lib/mailer/email-html');

test('HTML emails are sanitized: no scripts, handlers or javascript: links; email markup kept', () => {
  const dirty = '<!doctype html><html><head><style>@import url(x.css); p{color:red}</style><script>alert(1)</script></head>'
    + '<body style="margin:0"><table width="600" cellpadding="0" style="background:#fff"><tr><td align="center" onclick="x()">'
    + '<a href="javascript:alert(1)">bad</a> <a href="https://ok.example" target="_blank">ok</a>'
    + '<img src="https://cdn.example/a.png" onerror="x()" alt="a"><iframe src="https://evil.example"></iframe><form><input></form>'
    + '</td></tr></table></body></html>';
  const clean = sanitizeEmailHtml(dirty);
  assert.doesNotMatch(clean, /<script|alert\(1\)|onclick|onerror|<iframe|<form|<input|@import|javascript:/i);
  assert.match(clean, /<table width="600" cellpadding="0" style="background:#fff">/);
  assert.match(clean, /<td align="center">/);
  assert.match(clean, /<a href="https:\/\/ok\.example" target="_blank" rel="noopener noreferrer">ok<\/a>/);
  assert.match(clean, /<img src="https:\/\/cdn\.example\/a\.png" alt="a" \/>|<img src="https:\/\/cdn\.example\/a\.png" alt="a">/);
  assert.match(clean, /<style>\s*p\{color:red\}<\/style>/);
  // The editor works on the body; the shell round-trips.
  const parts = splitEmailDocument(clean);
  assert.match(parts.before, /<body style="margin:0">$/);
  assert.equal(joinEmailDocument(parts.before, parts.inner, parts.after), clean);
  assert.match(joinEmailDocument('', '<p>Hi</p>', ''), /<body[^>]*>\n<p>Hi<\/p>\n<\/body>/);
  assert.equal(htmlToText('<h1>Hello</h1><p>Line &amp; more<br>next</p><ul><li>One</li></ul>'), 'Hello\nLine & more\nnext\n• One');
});

test('HTML emails render with escaped tokens, the logo, the preheader and our unsubscribe footer', () => {
  const brand = { logoUrl: 'https://cdn.example/l.png', primaryColor: '#2563EB', secondaryColor: '#F59E0B' };
  const content = {
    subject: 'Hi {{first_name}}', preheader: 'For {{first_name}}', body: 'ignored', ctaLabel: '', ctaUrl: '',
    html: '<html><head><title>x</title></head><body style="background:#eee"><div>{{logo}}</div><p>Dear {{first_name}}</p><p><a href="{{event_venue}}">x</a></p><script>bad()</script></body></html>',
  };
  const r = renderEmail('diwali', content, { first_name: '<b>Priya</b>', sender_name: 'Acme', event_venue: 'javascript:alert(1)' }, { brand, unsubscribeUrl: 'https://u.example/x' });
  assert.equal(r.subject, 'Hi <b>Priya</b>');
  assert.match(r.html, /^<!doctype html>\n<html>/);
  assert.match(r.html, /<body style="background:#eee"><div style="display:none;[^"]*">For &lt;b&gt;Priya&lt;\/b&gt;<\/div>/);
  assert.match(r.html, /<div><img src="https:\/\/cdn\.example\/l\.png" alt="Acme"/);
  assert.match(r.html, /<p>Dear &lt;b&gt;Priya&lt;\/b&gt;<\/p>/);
  assert.doesNotMatch(r.html, /bad\(\)|javascript:/);
  assert.match(r.html, /Sent by Acme via EveryMoment\./);
  assert.match(r.html, /<a href="https:\/\/u\.example\/x" target="_blank"[^>]*>Unsubscribe<\/a>/);
  assert.match(r.text, /^Dear <b>Priya<\/b>/);
  assert.match(r.text, /Unsubscribe: https:\/\/u\.example\/x/);
  // Without a brand logo, {{logo}} just disappears.
  assert.doesNotMatch(renderEmail('diwali', content, {}).html, /\{\{\s*logo|<img/);
});

test('switching to the HTML editor starts from the current design, with tokens and {{logo}} kept', () => {
  const brand = { logoUrl: 'https://cdn.example/l.png', primaryColor: '#2563EB', secondaryColor: '#F59E0B' };
  const html = starterEmailHtml('diwali', { subject: 'Hello {{first_name}}', preheader: 'pre', body: 'Dear {{first_name}},\n\n{{logo}}', ctaLabel: 'Go', ctaUrl: 'https://go.example' }, { brand });
  assert.match(html, /Hello \{\{first_name\}\}<\/h1>/);
  assert.match(html, /Dear \{\{first_name\}\},/);
  assert.equal((html.match(/\{\{logo\}\}/g) ?? []).length, 2);
  assert.doesNotMatch(html, /<img|Unsubscribe|display:none/);
  assert.match(html, /href="https:\/\/go\.example\/"/);
});

test('templates and campaigns store sanitized HTML and refuse oversized HTML', async () => {
  const repo = new LocalStorageMailerRepository(memoryStore());
  await repo.load();
  const t = await repo.saveTemplate({ name: 'AI', kind: 'diwali', subject: 'S', preheader: '', body: 'b', ctaLabel: '', ctaUrl: '', html: '<p onclick="x()">Hi {{first_name}}</p><script>x()</script>' });
  assert.equal(t.html, '<p>Hi {{first_name}}</p>');
  const plain = await repo.saveTemplate({ name: 'Plain', kind: 'diwali', subject: 'S', preheader: '', body: 'b', ctaLabel: '', ctaUrl: '' });
  assert.equal(plain.html, '');
  await assert.rejects(
    repo.saveTemplate({ name: 'Big', kind: 'diwali', subject: 'S', preheader: '', body: '', ctaLabel: '', ctaUrl: '', html: `<p>${'x'.repeat(60_000)}</p>` }),
    /too large/,
  );
  const c = await repo.saveCampaign({ name: 'C', kind: 'diwali', templateId: t.id, senderName: '', eventId: null, audience: { contactIds: [], listIds: [] }, subject: 'S', preheader: '', body: '', ctaLabel: '', ctaUrl: '', html: '<p>Hi</p><img src="javascript:x">' });
  assert.equal(c.html, '<p>Hi</p>');
});

test('personal letter style: plain white email, no header/branding, unsubscribe kept; saved and kept by automations', async () => {
  const brand = { logoUrl: 'https://cdn.example/l.png', primaryColor: '#2563EB', secondaryColor: '#F59E0B' };
  const content = { subject: 'Happy Diwali, {{first_name}}', preheader: 'A note for you', body: 'Dear {{first_name}},\n\nThank you for your trust.', ctaLabel: 'Our site', ctaUrl: 'https://ex.example', style: 'personal' };
  const r = renderEmail('diwali', content, { first_name: 'Priya', sender_name: 'Krushna (HR)' }, { brand, unsubscribeUrl: 'https://u.example/x' });
  assert.match(r.html, /<body style="margin:0;padding:0;background:#ffffff;">/);
  assert.match(r.html, /<p [^>]*>Dear Priya,<\/p>/);
  assert.match(r.html, /Our site: <a href="https:\/\/ex\.example\/"/);
  assert.match(r.html, /<a href="https:\/\/u\.example\/x"[^>]*>Unsubscribe<\/a>/);
  assert.doesNotMatch(r.html, /<h1|<img|via EveryMoment|Happy Diwali<\/div>|#5b1a1a|#2563EB|border-radius:999px/i);
  assert.doesNotMatch(r.text, /EveryMoment/);
  assert.match(r.text, /Unsubscribe: https:\/\/u\.example\/x$/);
  // The designed style is unchanged.
  assert.match(renderEmail('diwali', { ...content, style: 'designed' }, {}, {}).html, /via EveryMoment/);

  const repo = new LocalStorageMailerRepository(memoryStore());
  await repo.load();
  const t = await repo.saveTemplate({ name: 'P', kind: 'diwali', subject: 'S', preheader: '', body: 'b', ctaLabel: '', ctaUrl: '', style: 'personal' });
  assert.equal(t.style, 'personal');
  assert.equal((await repo.saveTemplate({ name: 'D', kind: 'diwali', subject: 'S', preheader: '', body: 'b', ctaLabel: '', ctaUrl: '', style: 'weird' })).style, 'designed');

  const { applyAutomationTokens } = load('lib/mailer/automations');
  assert.equal(applyAutomationTokens(content, {}).style, 'personal');
});

test('contact photos: saved, kept when left out, cleared with null, bad values rejected', async () => {
  const { cleanContactPhotoUrl } = load('lib/mailer/contact-photo');
  const repo = new LocalStorageMailerRepository(memoryStore(), () => Date.UTC(2026, 11, 24));
  await repo.load();
  const base = { firstName: 'Alka', lastName: 'K', email: 'photo@x.example', company: '', phone: '', eventIds: [], roles: [], subscribed: true };
  const inline = 'data:image/png;base64,iVBORw0KGgo=';
  const c = await repo.saveContact({ ...base, photoUrl: inline });
  assert.equal(c.photoUrl, inline);
  // Leaving photoUrl out (e.g. an older caller) keeps the photo.
  assert.equal((await repo.saveContact({ ...base, company: 'Acme' }, c.id)).photoUrl, inline);
  assert.equal((await repo.saveContact({ ...base, photoUrl: 'https://cdn.example/p.png' }, c.id)).photoUrl, 'https://cdn.example/p.png');
  assert.equal((await repo.saveContact({ ...base, photoUrl: null }, c.id)).photoUrl, null);
  await assert.rejects(repo.saveContact({ ...base, photoUrl: 'javascript:alert(1)' }, c.id), /photo/);
  await assert.rejects(repo.saveContact({ ...base, photoUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }, c.id), /photo/);
  assert.equal(cleanContactPhotoUrl('http://insecure.example/p.png').ok, false);
  assert.deepEqual(cleanContactPhotoUrl(''), { ok: true, value: null });
});

test('Company Profile: name required, address kept, saved once for every email', async () => {
  const { cleanCompanyProfileInput, companyProfileOf, companyNameOf } = load('lib/mailer/company');
  assert.match(cleanCompanyProfileInput({ name: '  ', address: '' }).error, /company name/);
  assert.deepEqual(cleanCompanyProfileInput({ name: '  Krushna53   Pvt ', address: ' Office 12 \n\n  Mumbai  ' }).value, { name: 'Krushna53 Pvt', address: 'Office 12\nMumbai' });
  assert.match(cleanCompanyProfileInput({ name: 'x'.repeat(121) }).error, /under 120/);
  // Older data: the name typed on the Automations page still counts.
  assert.equal(companyNameOf({ automations: { announcementSchedule: { companyName: 'ABC' } } }), 'ABC');
  assert.equal(companyProfileOf({}), null);
  const repo = new LocalStorageMailerRepository(memoryStore());
  await assert.rejects(repo.saveCompanyProfile({ name: '', address: '' }), /company name/);
  const saved = await repo.saveCompanyProfile({ name: 'Krushna53', address: 'Mumbai' });
  assert.equal(saved.name, 'Krushna53');
  const data = await repo.load();
  assert.equal(companyNameOf(data), 'Krushna53');
  assert.equal(companyProfileOf(data).address, 'Mumbai');
});
