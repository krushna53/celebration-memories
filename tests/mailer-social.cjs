/* eslint-disable @typescript-eslint/no-require-imports */
// Event Mailer → Social posts (LinkedIn / Instagram). Run with: node --test tests/mailer-social.cjs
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
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
        fileName: file,
      }).outputText,
      file,
    );
    return m.exports;
  }
  return load;
}

const S = () => makeLoader()('lib/mailer/social');

function contact(id, extra = {}) {
  return {
    id, firstName: id[0].toUpperCase() + id.slice(1), lastName: 'Test', email: `${id}@x.example`, company: '', phone: '',
    eventIds: [], roles: ['employee'], dateOfBirth: '', joiningDate: '', department: '', subscribed: true, createdAt: '', updatedAt: '', ...extra,
  };
}

test('captions: names, years and company filled; empty company line dropped; "1 year"', () => {
  const { socialCaption, defaultSocialSettings } = S();
  const settings = defaultSocialSettings();
  const people = [{ contact: contact('rahul', { lastName: 'Sharma' }), years: 0 }, { contact: contact('priya', { lastName: 'Singh' }), years: 0 }];
  const birthday = socialCaption('birthday', people, settings, 'Krushna Web Works');
  assert.match(birthday, /^Happy Birthday, Rahul Sharma & Priya Singh! 🎂/);
  assert.match(birthday, /With love, Team Krushna Web Works/);
  assert.doesNotMatch(socialCaption('birthday', people, settings, ''), /Team \n|With love/);
  const anniversary = socialCaption('anniversary', [{ contact: contact('vinod', { lastName: 'Kh' }), years: 1 }], settings, 'ABC');
  assert.match(anniversary, /^Congratulations, Vinod Kh, on 1 year with ABC!/);
});

test('LinkedIn text: reserved characters escaped, #hashtags kept as hashtags; API version two months back', () => {
  const { linkedinCommentary, linkedinApiVersion } = S();
  assert.equal(linkedinCommentary('Hi (team) @all_good! #HappyBirthday'), 'Hi \\(team\\) \\@all\\_good! {hashtag|\\#|HappyBirthday}');
  assert.equal(linkedinApiVersion(Date.UTC(2026, 10, 30)), '202609');
  assert.equal(linkedinApiVersion(Date.UTC(2026, 0, 15)), '202511');
  assert.equal(linkedinApiVersion(Date.UTC(2026, 0, 15), '202504'), '202504');
});

// --- drafts + posting with stand-ins for Firestore, Storage and the networks ---------

function fakeFirestore() {
  const docs = new Map();
  const snap = (p, d) => ({ id: p.split('/').pop(), exists: d !== undefined, data: () => (d ? structuredClone(d) : undefined), get: (f) => d?.[f] });
  function docRef(p) {
    return {
      path: p,
      get: async () => snap(p, docs.get(p)),
      set: async (d) => void docs.set(p, structuredClone(d)),
      update: async (d) => void docs.set(p, { ...docs.get(p), ...structuredClone(d) }),
      delete: async () => void docs.delete(p),
      collection: (n) => coll(`${p}/${n}`),
    };
  }
  function coll(p) {
    const q = (filters) => ({
      where: (f, op, v) => q([...filters, [f, v]]),
      get: async () => ({
        docs: [...docs.entries()]
          .filter(([k]) => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/'))
          .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
          .map(([k, d]) => snap(k, d)),
      }),
    });
    return { ...q([]), doc: (id) => docRef(`${p}/${id}`) };
  }
  const db = {
    collection: (n) => coll(n),
    async runTransaction(fn) {
      const ops = [];
      const result = await fn({ get: (r) => r.get(), set: (r, d) => ops.push([r.path, d]) });
      for (const [p, d] of ops) docs.set(p, structuredClone(d));
      return result;
    },
  };
  return { db, docs };
}

function setup({ connected = ['linkedin', 'instagram'], igHost = 'instagram' } = {}) {
  const fake = fakeFirestore();
  const cards = [];
  const load = makeLoader({
    'services/mailer-firestore': { mailerFirestore: () => fake.db, mailerTenantDoc: (id) => fake.db.collection('mailerTenants').doc(id) },
    'services/mailer/social-card': {
      createSocialCard: async (tenant, postId, input) => {
        cards.push(input);
        return `https://cdn.example/${postId}-${cards.length}.jpg`;
      },
      removeSocialCard: async () => {},
    },
    'services/mailer/social-accounts': {
      socialCredentials: async (tenant, provider) => {
        if (!connected.includes(provider)) throw new (load('features/mailer/repository/types').MailerError)(`${provider} isn't connected.`);
        return { accountId: provider === 'linkedin' ? 'abc123' : '17841400000', token: `tok-${provider}`, name: 'Me', graphHost: igHost };
      },
      graphBase: (host) => `https://graph.${host}.com`,
    },
  });
  return { fake, cards, svc: load('services/mailer/social-posts') };
}

function mailerData(contacts) {
  return { version: 1, events: [], contacts, lists: [], templates: [], campaigns: [], automations: { rules: {}, senderId: null, senderName: '', announcementSchedule: { sendAt: '09:30', nonWorkingDay: 'next_working_day', companyName: 'ABC' } } };
}

function fakeNetworks({ instagramStatus = 'FINISHED', linkedinFail = false } = {}) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    const ok = (body, headers = {}) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', ...headers } });
    if (u.startsWith('https://cdn.example/')) return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200 });
    if (u.includes('/rest/images?action=initializeUpload')) {
      return linkedinFail
        ? new Response(JSON.stringify({ message: 'Token expired' }), { status: 401 })
        : ok({ value: { uploadUrl: 'https://upload.linkedin.example/x', image: 'urn:li:image:1' } });
    }
    if (u === 'https://upload.linkedin.example/x') return new Response('', { status: 201 });
    if (u.endsWith('/rest/posts')) return new Response('', { status: 201, headers: { 'x-restli-id': 'urn:li:share:999' } });
    if (u.endsWith('/17841400000/media')) return ok({ id: 'container-1' });
    if (u.includes('/container-1?')) return ok({ status_code: instagramStatus });
    if (u.endsWith('/17841400000/media_publish')) return ok({ id: 'media-1' });
    if (u.includes('/media-1?')) return ok({ permalink: 'https://www.instagram.com/p/abc/' });
    return new Response('not found', { status: 404 });
  };
  return { calls, fetcher };
}

const DAY = '2026-11-30';

test('drafts: one per type per day, combined names, refreshed when people change, edited captions kept', async () => {
  const { svc, cards } = setup();
  const contacts = [contact('alka', { dateOfBirth: '1995-11-30' }), contact('nikita', { dateOfBirth: '1996-11-30', joiningDate: '2024-11-30' }), contact('vinod')];
  let posts = await svc.ensureSocialDrafts('t1', mailerData(contacts), DAY);
  assert.deepEqual(posts.map((p) => [p.id, p.celebrantNames.join(' + '), p.status]), [
    ['anniversary_2026-11-30', 'Nikita Test', 'draft'],
    ['birthday_2026-11-30', 'Alka Test + Nikita Test', 'draft'],
  ]);
  assert.match(posts[1].caption, /^Happy Birthday, Alka Test & Nikita Test!/);
  assert.equal(cards.length, 2);
  // Opening the page again changes nothing.
  await svc.ensureSocialDrafts('t1', mailerData(contacts), DAY);
  assert.equal(cards.length, 2);
  // An edited caption survives a new name being added.
  await svc.updateSocialCaption('t1', 'birthday_2026-11-30', 'My own words #Team');
  contacts[2].dateOfBirth = '1990-11-30';
  posts = await svc.ensureSocialDrafts('t1', mailerData(contacts), DAY);
  const birthday = posts.find((p) => p.kind === 'birthday');
  assert.equal(birthday.celebrantNames.length, 3);
  assert.equal(birthday.caption, 'My own words #Team');
  assert.equal(cards.length, 3);
  await assert.rejects(svc.updateSocialCaption('t1', 'birthday_2026-11-30', 'x'.repeat(2201)), /2,200/);
  await assert.rejects(svc.updateSocialCaption('t1', '../evil', 'x'), /doesn't exist/);
});

test('posting: LinkedIn (image + post) and Instagram (container → publish), once only', async () => {
  const { svc } = setup();
  await svc.ensureSocialDrafts('t1', mailerData([contact('alka', { dateOfBirth: '1995-11-30' })]), DAY);
  const { calls, fetcher } = fakeNetworks();
  const post = await svc.publishSocialPost('t1', 'birthday_2026-11-30', ['linkedin', 'instagram'], fetcher);
  assert.equal(post.status, 'posted');
  assert.equal(post.targets.linkedin.status, 'posted');
  assert.equal(post.targets.linkedin.url, 'https://www.linkedin.com/feed/update/urn:li:share:999/');
  assert.equal(post.targets.instagram.url, 'https://www.instagram.com/p/abc/');

  const create = calls.find((c) => c.url.endsWith('/rest/posts'));
  const body = JSON.parse(create.init.body);
  assert.equal(body.author, 'urn:li:person:abc123');
  assert.equal(body.visibility, 'PUBLIC');
  assert.equal(body.content.media.id, 'urn:li:image:1');
  assert.match(body.commentary, /\{hashtag\|\\#\|HappyBirthday\}/);
  assert.match(create.init.headers['LinkedIn-Version'], /^\d{6}$/);
  const ig = calls.find((c) => c.url.endsWith('/media'));
  assert.equal(ig.init.body.get('image_url'), 'https://cdn.example/birthday_2026-11-30-1.jpg');
  assert.match(ig.init.body.get('caption'), /Happy Birthday, Alka Test/);

  await assert.rejects(svc.publishSocialPost('t1', 'birthday_2026-11-30', ['linkedin'], fetcher), /Already posted/);
  await assert.rejects(svc.updateSocialCaption('t1', 'birthday_2026-11-30', 'late edit'), /already been published/);
});

test('posting: a failure is recorded per network and can be retried; dismissed posts are not posted', async () => {
  const { svc } = setup();
  await svc.ensureSocialDrafts('t1', mailerData([contact('alka', { dateOfBirth: '1995-11-30' })]), DAY);
  const broken = fakeNetworks({ linkedinFail: true });
  let post = await svc.publishSocialPost('t1', 'birthday_2026-11-30', ['linkedin', 'instagram'], broken.fetcher);
  assert.equal(post.targets.linkedin.status, 'failed');
  assert.match(post.targets.linkedin.error, /connection has expired/);
  assert.equal(post.targets.instagram.status, 'posted');
  // Retry only LinkedIn.
  post = await svc.publishSocialPost('t1', 'birthday_2026-11-30', ['linkedin', 'instagram'], fakeNetworks().fetcher);
  assert.equal(post.targets.linkedin.status, 'posted');

  await svc.ensureSocialDrafts('t1', mailerData([contact('x', { joiningDate: '2020-11-30' })]), DAY);
  await svc.setSocialPostStatus('t1', 'anniversary_2026-11-30', 'dismissed');
  await assert.rejects(svc.publishSocialPost('t1', 'anniversary_2026-11-30', ['linkedin'], fakeNetworks().fetcher), /dismissed/);
  // Instagram still processing the image → error, nothing published.
  await svc.setSocialPostStatus('t1', 'anniversary_2026-11-30', 'draft');
  const slow = fakeNetworks({ instagramStatus: 'ERROR' });
  post = await svc.publishSocialPost('t1', 'anniversary_2026-11-30', ['instagram'], slow.fetcher);
  assert.equal(post.targets.instagram.status, 'failed');
  assert.equal(slow.calls.some((c) => c.url.endsWith('/media_publish')), false);
});

test('connecting: the OAuth URLs ask for the right permissions; tokens are stored encrypted', async () => {
  process.env.LINKEDIN_CLIENT_ID = 'li-id';
  process.env.LINKEDIN_CLIENT_SECRET = 'li-secret';
  process.env.INSTAGRAM_APP_ID = 'ig-id';
  process.env.INSTAGRAM_APP_SECRET = 'ig-secret';
  process.env.MAILER_CREDENTIAL_ENCRYPTION_KEY = 'test-key-that-is-at-least-32-characters-long';
  const fake = fakeFirestore();
  const load = makeLoader({ 'services/mailer-firestore': { mailerTenantDoc: (id) => fake.db.collection('mailerTenants').doc(id) } });
  const acc = load('services/mailer/social-accounts');
  const li = new URL(await acc.authorizeUrl('linkedin', 'https://app.example', 'st8'));
  assert.equal(li.searchParams.get('scope'), 'openid profile w_member_social');
  assert.equal(li.searchParams.get('redirect_uri'), 'https://app.example/api/mailer/social/callback/linkedin');
  const ig = new URL(await acc.authorizeUrl('instagram', 'https://app.example', 'st8'));
  assert.equal(ig.searchParams.get('scope'), 'instagram_business_basic,instagram_business_content_publish');

  const fetcher = async (url) => {
    const u = String(url);
    const ok = (b) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes('linkedin.com/oauth/v2/accessToken')) return ok({ access_token: 'LI-SECRET-TOKEN', expires_in: 5184000 });
    if (u.includes('/v2/userinfo')) return ok({ sub: 'abc123', name: 'Krushna Works' });
    return new Response('{}', { status: 404 });
  };
  const view = await acc.completeConnection('t1', 'linkedin', 'code1', 'https://app.example', fetcher);
  assert.equal(view.name, 'Krushna Works');
  const stored = [...fake.docs.values()][0];
  assert.equal(stored.accountId, 'abc123');
  assert.doesNotMatch(stored.token, /LI-SECRET-TOKEN/);
  const creds = await acc.socialCredentials('t1', 'linkedin');
  assert.equal(creds.token, 'LI-SECRET-TOKEN');
  // Another company can't use this ciphertext.
  fake.docs.set('mailerTenants/t2/socialAccounts/linkedin', stored);
  await assert.rejects(acc.socialCredentials('t2', 'linkedin'), /can't be read/);
  const list = await acc.listSocialAccounts('t1');
  assert.deepEqual(list.map((a) => [a.provider, a.connected]), [['linkedin', true], ['instagram', false]]);
});

test('posting: an account connected through Unified login posts via graph.facebook.com', async () => {
  const { svc } = setup({ connected: ['instagram'], igHost: 'facebook' });
  await svc.ensureSocialDrafts('t1', mailerData([contact('alka', { dateOfBirth: '1995-11-30' })]), DAY);
  const { calls, fetcher } = fakeNetworks();
  const post = await svc.publishSocialPost('t1', 'birthday_2026-11-30', ['instagram'], fetcher);
  assert.equal(post.targets.instagram.status, 'posted');
  const igCalls = calls.filter((c) => c.url.includes('17841400000'));
  assert.ok(igCalls.length >= 2);
  assert.ok(igCalls.every((c) => c.url.startsWith('https://graph.facebook.com/')));
});

test('connecting Instagram through Unified login (INSTAGRAM_CONFIG_ID)', async (t) => {
  process.env.INSTAGRAM_APP_ID = 'meta-app';
  process.env.INSTAGRAM_APP_SECRET = 'meta-secret';
  process.env.INSTAGRAM_CONFIG_ID = 'cfg-42';
  process.env.MAILER_CREDENTIAL_ENCRYPTION_KEY = 'test-key-that-is-at-least-32-characters-long';
  t.after(() => delete process.env.INSTAGRAM_CONFIG_ID);
  const fake = fakeFirestore();
  const load = makeLoader({ 'services/mailer-firestore': { mailerTenantDoc: (id) => fake.db.collection('mailerTenants').doc(id) } });
  const acc = load('services/mailer/social-accounts');

  const url = new URL(await acc.authorizeUrl('instagram', 'https://app.example', 'st8'));
  assert.equal(url.origin + url.pathname, 'https://www.facebook.com/dialog/oauth');
  assert.equal(url.searchParams.get('config_id'), 'cfg-42');
  assert.equal(url.searchParams.get('client_id'), 'meta-app');
  assert.equal(url.searchParams.get('override_default_response_type'), 'true');
  assert.equal(url.searchParams.get('state'), 'st8');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.example/api/mailer/social/callback/instagram');

  const ok = (b) => new Response(JSON.stringify(b), { status: 200 });
  const bad = () => new Response(JSON.stringify({ error: { message: 'Invalid OAuth access token' } }), { status: 400 });

  // 1) "Instagram Login Compatible" token: graph.instagram.com/me answers → posts go there.
  const seen = [];
  const compatible = async (u) => {
    u = String(u);
    seen.push(u);
    if (u.startsWith('https://graph.facebook.com/oauth/access_token')) return ok({ access_token: 'SUAT-SECRET' });
    // Raw text with a bare 17-digit number, as Meta may send it (a JS number literal would already be rounded).
    if (u.startsWith('https://graph.instagram.com/me?')) return new Response('{"user_id":17841452745565331,"username":"al.ka8094"}', { status: 200 });
    return bad();
  };
  let view = await acc.completeConnection('t1', 'instagram', 'code1', 'https://app.example', compatible);
  assert.equal(view.name, '@al.ka8094');
  assert.equal(view.expiresAt, null); // system-user token: never expires
  const exchange = new URL(seen[0]);
  assert.equal(exchange.searchParams.get('client_secret'), 'meta-secret');
  assert.equal(exchange.searchParams.get('code'), 'code1');
  let creds = await acc.socialCredentials('t1', 'instagram', async () => assert.fail('no refresh call expected'));
  assert.deepEqual([creds.accountId, creds.token, creds.graphHost], ['17841452745565331', 'SUAT-SECRET', 'instagram']);
  assert.doesNotMatch(JSON.stringify([...fake.docs.values()]), /SUAT-SECRET/);

  // 2) Plain Facebook user token: short-lived → exchanged, account found through a Page → posts via graph.facebook.com.
  const viaPage = async (u) => {
    u = String(u);
    if (u.includes('grant_type=fb_exchange_token')) return ok({ access_token: 'LONG', expires_in: 5184000 });
    if (u.startsWith('https://graph.facebook.com/oauth/access_token')) return ok({ access_token: 'SHORT', expires_in: 3600 });
    if (u.startsWith('https://graph.facebook.com/me/accounts?')) {
      assert.match(u, /access_token=LONG/);
      return ok({ data: [{ id: 'page-no-ig' }, { id: 'page1', instagram_business_account: { id: '1784', username: 'krushna' } }] });
    }
    return bad();
  };
  view = await acc.completeConnection('t1', 'instagram', 'code2', 'https://app.example', viaPage);
  assert.equal(view.name, '@krushna');
  creds = await acc.socialCredentials('t1', 'instagram');
  assert.deepEqual([creds.accountId, creds.token, creds.graphHost], ['1784', 'LONG', 'facebook']);

  // 2b) System-user token from a Business Login configuration: the account comes from debug_token's granular scopes.
  const viaDebug = async (u) => {
    u = String(u);
    if (u.startsWith('https://graph.facebook.com/oauth/access_token')) return ok({ access_token: 'SUAT2' });
    if (u.includes('/me/accounts')) return ok({ data: [] });
    if (u.startsWith('https://graph.facebook.com/debug_token?')) {
      assert.match(u, /access_token=meta-app%7Cmeta-secret/);
      return ok({ data: { granular_scopes: [{ scope: 'ads_read', target_ids: ['act_1'] }, { scope: 'instagram_basic', target_ids: ['999'] }, { scope: 'instagram_content_publish', target_ids: ['17841452745565331'] }] } });
    }
    if (u.startsWith('https://graph.facebook.com/17841452745565331?')) return ok({ username: 'al.ka8094' });
    return bad();
  };
  view = await acc.completeConnection('t1', 'instagram', 'code2b', 'https://app.example', viaDebug);
  assert.equal(view.name, '@al.ka8094');
  creds = await acc.socialCredentials('t1', 'instagram');
  assert.deepEqual([creds.accountId, creds.token, creds.graphHost], ['17841452745565331', 'SUAT2', 'facebook']);
  await acc.completeConnection('t1', 'instagram', 'code2c', 'https://app.example', viaPage);

  // 2d) SYSTEM_USER token, scopes without target ids (what Meta really returned): found through the business portfolio.
  const sysUser = (extra) => async (u) => {
    u = String(u);
    if (u.startsWith('https://graph.facebook.com/oauth/access_token')) return ok({ access_token: 'SUAT3' });
    if (u.includes('/me/accounts')) return ok({ data: [] });
    if (u.startsWith('https://graph.facebook.com/debug_token?')) return ok({ data: { type: 'SYSTEM_USER', granular_scopes: [{ scope: 'instagram_basic' }, { scope: 'instagram_content_publish' }] } });
    return extra(u) ?? bad();
  };
  view = await acc.completeConnection('t1', 'instagram', 'code2d', 'https://app.example', sysUser((u) => {
    if (u.startsWith('https://graph.facebook.com/me/businesses?')) return ok({ data: [{ id: '1719401729761679' }] });
    if (u.startsWith('https://graph.facebook.com/1719401729761679/owned_instagram_accounts?')) return ok({ data: [{ id: '17841452745565331', username: 'al.ka8094' }] });
    return null;
  }));
  assert.equal(view.name, '@al.ka8094');
  assert.equal((await acc.socialCredentials('t1', 'instagram')).accountId, '17841452745565331');
  // …or, when the business can't be listed, the INSTAGRAM_ACCOUNT_ID the token can read.
  process.env.INSTAGRAM_ACCOUNT_ID = '17841452745565331';
  t.after(() => delete process.env.INSTAGRAM_ACCOUNT_ID);
  view = await acc.completeConnection('t1', 'instagram', 'code2e', 'https://app.example', sysUser((u) => (u.startsWith('https://graph.facebook.com/17841452745565331?') ? ok({ username: 'al.ka8094' }) : null)));
  assert.equal(view.name, '@al.ka8094');
  // A configured id the token can't read is not used.
  await assert.rejects(acc.completeConnection('t1', 'instagram', 'code2f', 'https://app.example', sysUser(() => null)), /no Instagram business account/);
  delete process.env.INSTAGRAM_ACCOUNT_ID;
  await acc.completeConnection('t1', 'instagram', 'code2g', 'https://app.example', viaPage);

  // 3) No Instagram account shared → a clear error, nothing stored over the old connection.
  const none = async (u) => (String(u).startsWith('https://graph.facebook.com/oauth/access_token') ? ok({ access_token: 'X' }) : String(u).includes('/me/accounts') ? ok({ data: [] }) : bad());
  await assert.rejects(acc.completeConnection('t1', 'instagram', 'code3', 'https://app.example', none), /no Instagram business account/);
  assert.equal((await acc.socialCredentials('t1', 'instagram')).accountId, '1784');
  await assert.rejects(acc.completeConnection('t1', 'instagram', 'code4', 'https://app.example', async () => bad()), /Meta didn't accept/);
});

test('Instagram Settings page: saved Meta app wins over .env; secret encrypted and never returned', async (t) => {
  process.env.INSTAGRAM_APP_ID = 'env-app';
  process.env.INSTAGRAM_APP_SECRET = 'env-secret';
  process.env.MAILER_CREDENTIAL_ENCRYPTION_KEY = 'test-key-that-is-at-least-32-characters-long';
  delete process.env.INSTAGRAM_CONFIG_ID;
  t.after(() => {
    delete process.env.INSTAGRAM_APP_ID;
    delete process.env.INSTAGRAM_APP_SECRET;
  });
  const fake = fakeFirestore();
  const load = makeLoader({ 'services/mailer-firestore': { mailerTenantDoc: (id) => fake.db.collection('mailerTenants').doc(id) } });
  const acc = load('services/mailer/social-accounts');

  let view = await acc.loadInstagramConfig('t1');
  assert.equal(view.saved, false);
  assert.equal(view.serverConfigured, true);
  assert.equal((await acc.instagramSettings('t1')).source, 'server');

  await assert.rejects(acc.saveInstagramConfig('t1', { appId: 'abc' }), /App ID is a number/);
  await assert.rejects(acc.saveInstagramConfig('t1', { appId: '1730265768670098' }), /App Secret too/);
  await assert.rejects(acc.saveInstagramConfig('t1', { appId: '1730265768670098', appSecret: 'x'.repeat(32), graphVersion: '23' }), /v23\.0/);

  const secret = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
  view = await acc.saveInstagramConfig('t1', { appId: '1730265768670098', appSecret: secret, configId: '4200000000', accountId: '17841452745565331', graphVersion: 'v23.0' });
  assert.equal(view.appSecretSet, true);
  assert.ok(!JSON.stringify(view).includes(secret));
  const stored = fake.docs.get('mailerTenants/t1/social/instagramConfig');
  assert.ok(stored.appSecret && !stored.appSecret.includes(secret));

  const s = await acc.instagramSettings('t1');
  assert.deepEqual([s.source, s.appId, s.appSecret, s.configId, s.graphVersion], ['saved', '1730265768670098', secret, '4200000000', 'v23.0']);
  // Other companies still use .env.
  assert.equal((await acc.instagramSettings('t2')).appId, 'env-app');

  const url = new URL(await acc.authorizeUrl('instagram', 'https://app.example', 'st8', 't1'));
  assert.equal(url.origin + url.pathname, 'https://www.facebook.com/v23.0/dialog/oauth');
  assert.equal(url.searchParams.get('client_id'), '1730265768670098');
  assert.equal(url.searchParams.get('config_id'), '4200000000');

  // Saving again with an empty secret keeps it.
  await acc.saveInstagramConfig('t1', { appId: '1730265768670098', appSecret: '', configId: '4200000000' });
  assert.equal((await acc.instagramSettings('t1')).appSecret, secret);

  view = await acc.clearInstagramConfig('t1');
  assert.equal(view.saved, false);
  assert.equal((await acc.instagramSettings('t1')).appId, 'env-app');
});

test('Instagram Settings page: connect with a pasted access token', async () => {
  process.env.MAILER_CREDENTIAL_ENCRYPTION_KEY = 'test-key-that-is-at-least-32-characters-long';
  delete process.env.INSTAGRAM_APP_ID;
  delete process.env.INSTAGRAM_APP_SECRET;
  delete process.env.INSTAGRAM_ACCOUNT_ID;
  const fake = fakeFirestore();
  const load = makeLoader({ 'services/mailer-firestore': { mailerTenantDoc: (id) => fake.db.collection('mailerTenants').doc(id) } });
  const acc = load('services/mailer/social-accounts');
  const ok = (b) => new Response(typeof b === 'string' ? b : JSON.stringify(b), { status: 200 });
  const bad = () => new Response(JSON.stringify({ error: { message: 'no' } }), { status: 400 });
  const token = 'EAAtestToken1234567890abcdef';

  await assert.rejects(acc.connectInstagramWithToken('t1', { token: '' }), /Paste the access token/);
  await assert.rejects(acc.connectInstagramWithToken('t1', { token: 'short' }), /doesn't look like an access token/);
  await assert.rejects(acc.connectInstagramWithToken('t1', { token, accountId: 'x1' }), /about 17 digits/);

  // Account id given: checked first. No app saved → no debug_token call.
  const seen = [];
  let view = await acc.connectInstagramWithToken('t1', { token, accountId: '17841452745565331' }, async (u) => {
    seen.push(String(u));
    return String(u).startsWith('https://graph.facebook.com/17841452745565331?') ? ok({ username: 'al.ka8094' }) : bad();
  });
  assert.equal(view.name, '@al.ka8094');
  assert.ok(!seen.some((u) => u.includes('debug_token')));
  let creds = await acc.socialCredentials('t1', 'instagram');
  assert.deepEqual([creds.accountId, creds.token, creds.graphHost], ['17841452745565331', token, 'facebook']);
  assert.ok(!fake.docs.get('mailerTenants/t1/socialAccounts/instagram').token.includes(token));

  // No id: found through the business portfolio (17-digit id kept exact).
  view = await acc.connectInstagramWithToken('t1', { token }, async (u) => {
    u = String(u);
    if (u.includes('/me/businesses')) return ok({ data: [{ id: '555' }] });
    if (u.includes('/555/owned_instagram_accounts')) return ok('{"data":[{"id":"17841452745565331","username":"al.ka8094"}]}');
    return bad();
  });
  assert.equal(view.name, '@al.ka8094');

  // With a saved app, an invalid token is refused before anything is stored.
  await acc.saveInstagramConfig('t2', { appId: '1730265768670098', appSecret: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6' });
  await assert.rejects(
    acc.connectInstagramWithToken('t2', { token }, async (u) => (String(u).includes('debug_token') ? ok({ data: { is_valid: false } }) : bad())),
    /isn't valid/,
  );
  assert.equal(fake.docs.has('mailerTenants/t2/socialAccounts/instagram'), false);

  // Nothing readable → clear error.
  await assert.rejects(acc.connectInstagramWithToken('t3', { token }, async () => bad()), /no Instagram business account/);
});
