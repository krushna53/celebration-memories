const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks = {}) {
  const module = { exports: {} };
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(src, {
    module, exports: module.exports, URL, URLSearchParams, AbortSignal, Response, Headers, Buffer, process, setTimeout, Date,
    console: { log() {}, error() {} },
    require: (name) => (name === 'server-only' ? {} : name === 'node:crypto' ? require('node:crypto') : mocks[name] ?? (() => { throw new Error(`unexpected require ${name}`); })()),
  });
  return module.exports;
}

process.env.SOCIAL_TOKEN_KEY = 'k'.repeat(40);
const crypto = load('lib/token-crypto.ts');
const share = load('services/social-share.ts', { '@/lib/constants': { SITE_URL: 'https://everymoment.in' } });
const oauth = load('lib/linkedin-oauth.ts', { '@/services/social-share': share });

test('tokens are encrypted, decrypt back, and tampering is detected', () => {
  const enc = crypto.encryptToken('AQX-secret-token');
  assert.ok(!enc.includes('AQX-secret-token'));
  assert.equal(crypto.decryptToken(enc), 'AQX-secret-token');
  assert.notEqual(crypto.encryptToken('AQX-secret-token'), enc, 'fresh IV each time');
  const parts = enc.split('.');
  parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith('AA') ? 'BB' : 'AA');
  assert.throws(() => crypto.decryptToken(parts.join('.')));
  const saved = process.env.SOCIAL_TOKEN_KEY;
  process.env.SOCIAL_TOKEN_KEY = 'short';
  assert.equal(crypto.tokenCryptoConfigured(), false);
  assert.throws(() => crypto.encryptToken('x'), /SOCIAL_TOKEN_KEY/);
  process.env.SOCIAL_TOKEN_KEY = saved;
});

test('only dashboard paths are allowed as return addresses', () => {
  assert.equal(oauth.safeReturnTo('/admin/linkedin?url=x'), '/admin/linkedin?url=x');
  assert.equal(oauth.safeReturnTo('https://evil.example/'), '/admin/linkedin');
  assert.equal(oauth.safeReturnTo('//evil.example'), '/admin/linkedin');
  assert.equal(oauth.safeReturnTo('/admin\\@evil'), '/admin/linkedin');
  assert.equal(oauth.safeReturnTo(null), '/admin/linkedin');
});

test('the authorize link asks for exactly the three permissions', () => {
  process.env.LINKEDIN_CLIENT_ID = 'cid';
  const u = new URL(oauth.authorizeUrl('https://everymoment.in', 'st8'));
  assert.equal(u.origin + u.pathname, 'https://www.linkedin.com/oauth/v2/authorization');
  assert.equal(u.searchParams.get('scope'), 'openid profile w_member_social');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://everymoment.in/api/linkedin/callback');
  assert.equal(u.searchParams.get('state'), 'st8');
});

test('screenshots are only accepted from the screenshot service', () => {
  assert.equal(share.isScreenshotUrl('https://iad.microlink.io/abc.jpeg'), true);
  assert.equal(share.isScreenshotUrl('http://iad.microlink.io/abc.jpeg'), false);
  assert.equal(share.isScreenshotUrl('https://microlink.io.evil.example/a.jpg'), false);
  assert.equal(share.isScreenshotUrl('http://169.254.169.254/latest'), false);
});

function actionsWith({ admin = { id: 'u1', role: 'client' }, creds = { token: 'usertok', memberId: 'mem9' } } = {}) {
  const posted = [];
  const fakeShare = {
    checkShareUrl: share.checkShareUrl,
    isScreenshotUrl: share.isScreenshotUrl,
    readPagePreview: async (url) => ({ url, title: 'Asha turns 30 | EveryMoment', description: 'd', image: null }),
    takeScreenshot: async () => ({ url: 'https://iad.microlink.io/s.jpeg' }),
    postPageToLinkedIn: async (input) => { posted.push(input); return { postId: 'urn:li:share:1', url: 'https://www.linkedin.com/feed/update/urn:li:share:1' }; },
  };
  const actions = load('features/linkedin-share/actions.ts', {
    '@/services/admin-auth': { getCurrentAdmin: async () => admin },
    '@/services/social-share': fakeShare,
    '@/services/social-connections': { getSocialCredentials: async () => creds, deleteSocialConnection: async () => true },
    '@/services/instagram-account': { instagramCredentials: async () => ({ error: 'not connected' }), postPageToInstagramAs: async () => { throw new Error('not used'); } },
  });
  return { actions, posted };
}

test('a host posts to their OWN profile with their own token', async () => {
  const { actions, posted } = actionsWith();
  const prep = await actions.prepareLinkedInShareAction('https://everymoment.in/events/asha-30');
  assert.equal(prep.success, true);
  assert.equal(prep.data.screenshotUrl, 'https://iad.microlink.io/s.jpeg');
  assert.match(prep.data.suggestedCaption, /^Asha turns 30 is live!/);

  const res = await actions.shareOnLinkedInAction({ url: 'https://everymoment.in/events/asha-30', caption: 'Come celebrate', screenshotUrl: prep.data.screenshotUrl });
  assert.equal(res.success, true);
  assert.equal(posted[0].token, 'usertok');
  assert.equal(posted[0].author, 'urn:li:person:mem9');
});

test('guards: signed out, other roles, bad links, foreign screenshots, expired connection', async () => {
  assert.equal((await actionsWith({ admin: null }).actions.shareOnLinkedInAction({ url: 'https://everymoment.in/x', caption: 'c', screenshotUrl: null })).success, false);
  assert.equal((await actionsWith({ admin: { id: 'o', role: 'organizer' } }).actions.prepareLinkedInShareAction('https://everymoment.in/x')).success, false);

  const { actions, posted } = actionsWith();
  assert.match((await actions.shareOnLinkedInAction({ url: 'https://evil.example/', caption: 'c', screenshotUrl: null })).error, /Only pages on/);
  assert.match((await actions.shareOnLinkedInAction({ url: 'https://everymoment.in/x', caption: 'c', screenshotUrl: 'http://169.254.169.254/' })).error, /screenshot/);
  assert.match((await actions.shareOnLinkedInAction({ url: 'https://everymoment.in/x', caption: '   ', screenshotUrl: null })).error, /caption/);
  assert.equal(posted.length, 0);

  const expired = actionsWith({ creds: { error: 'Your LinkedIn connection has expired. Please reconnect LinkedIn.' } });
  assert.match((await expired.actions.shareOnLinkedInAction({ url: 'https://everymoment.in/x', caption: 'c', screenshotUrl: null })).error, /reconnect/);
  assert.equal(expired.posted.length, 0);
});

test('token exchange sends the code with the app keys', async () => {
  process.env.LINKEDIN_CLIENT_ID = 'cid';
  process.env.LINKEDIN_CLIENT_SECRET = 'csecret';
  let sent;
  share.deps.fetch = async (url, init) => { sent = { url, body: new URLSearchParams(init.body) }; return new Response(JSON.stringify({ access_token: 'AT', expires_in: 5184000, scope: 'openid,profile,w_member_social' })); };
  const t = await oauth.exchangeCode('http://localhost:3000', 'the-code');
  assert.equal(sent.url, 'https://www.linkedin.com/oauth/v2/accessToken');
  assert.equal(sent.body.get('code'), 'the-code');
  assert.equal(sent.body.get('client_secret'), 'csecret');
  assert.equal(sent.body.get('redirect_uri'), 'http://localhost:3000/api/linkedin/callback');
  assert.equal(t.accessToken, 'AT');
  assert.equal(t.expiresIn, 5184000);
});
