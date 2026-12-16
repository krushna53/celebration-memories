const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks = {}) {
  const module = { exports: {} };
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(src, {
    module, exports: module.exports, URL, URLSearchParams, AbortSignal, Response, Headers, Buffer, process, Date, setTimeout, console: { log() {}, error() {} },
    require: (n) => (n === 'server-only' ? {} : n === 'node:crypto' ? require('node:crypto') : mocks[n] ?? (() => { throw new Error(`unexpected require ${n}`); })()),
  });
  return module.exports;
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

function fakeDeps(handler) {
  const calls = [];
  return {
    calls,
    deps: {
      fetch: async (url, init = {}) => { calls.push({ url, init }); return handler(url, init); },
      sleep: async () => {},
    },
  };
}

test('connect (Unified login): Meta login URL with config_id; code → never-expiring token; shared account read', async () => {
  Object.assign(process.env, { META_APP_ID: 'app1', META_APP_SECRET: 'sec1', META_INSTAGRAM_CONFIG_ID: 'cfg1' });
  delete process.env.META_INSTAGRAM_REDIRECT_URI;
  const { calls, deps } = fakeDeps((url) => {
    if (url.startsWith('https://graph.facebook.com/v26.0/oauth/access_token?')) return json({ access_token: 'SUAT', token_type: 'bearer' });
    if (url.startsWith('https://graph.facebook.com/v26.0/me/assigned_instagram_accounts?')) return json({ data: [{ id: '1789', username: 'asha' }] });
    throw new Error(url);
  });
  const ig = load('lib/instagram-oauth.ts', { '@/services/social-share': { deps } });
  assert.equal(ig.instagramOAuthConfigured(), true);

  const login = new URL(ig.instagramAuthorizeUrl('http://localhost:3000', 'st'));
  assert.equal(login.origin + login.pathname, 'https://www.facebook.com/dialog/oauth');
  assert.equal(login.searchParams.get('client_id'), 'app1');
  assert.equal(login.searchParams.get('config_id'), 'cfg1');
  assert.equal(login.searchParams.get('redirect_uri'), 'http://localhost:3000/api/instagram/callback');
  assert.equal(login.searchParams.get('response_type'), 'code');
  assert.equal(login.searchParams.get('state'), 'st');

  const tok = await ig.exchangeInstagramCode('http://localhost:3000', 'CODE');
  assert.equal(tok.accessToken, 'SUAT');
  assert.equal(tok.expiresIn, null, 'no expiry → stored as never expiring');
  const ex = new URL(calls[0].url).searchParams;
  assert.equal(ex.get('client_secret'), 'sec1');
  assert.equal(ex.get('code'), 'CODE');
  assert.equal(ex.get('redirect_uri'), 'http://localhost:3000/api/instagram/callback');

  assert.deepEqual({ ...(await ig.fetchInstagramProfile('SUAT')) }, { igUserId: '1789', username: 'asha' });
});

test('connect: no Instagram account shared → null; Meta error is passed on; missing config → not configured', async () => {
  const { deps } = fakeDeps((url) => {
    if (url.includes('/me/assigned_instagram_accounts?')) return json({ data: [] });
    if (url.includes('/oauth/access_token?')) return json({ error: { message: 'Invalid verification code format.' } }, 400);
    throw new Error(url);
  });
  const ig = load('lib/instagram-oauth.ts', { '@/services/social-share': { deps } });
  assert.equal(await ig.fetchInstagramProfile('T'), null);
  await assert.rejects(ig.exchangeInstagramCode('https://everymoment.in', 'bad'), /Invalid verification code/);
  delete process.env.META_INSTAGRAM_CONFIG_ID;
  assert.equal(ig.instagramOAuthConfigured(), false);
});

test('posting: container → wait → publish → permalink; caption carries the link; screenshot is the image', async () => {
  let polls = 0;
  const { calls, deps } = fakeDeps((url, init) => {
    if (url.endsWith('/1789/media') && init.method === 'POST') return json({ id: 'C1' });
    if (url.includes('/C1?')) return json({ status_code: ++polls < 2 ? 'IN_PROGRESS' : 'FINISHED' });
    if (url.endsWith('/1789/media_publish')) return json({ id: 'M1' });
    if (url.includes('/M1?')) return json({ permalink: 'https://www.instagram.com/p/ABC/' });
    throw new Error(url);
  });
  const share = { deps, withLink: (c, u) => `${c}\n\n👉 ${u}` };
  const acct = load('services/instagram-account.ts', { '@/lib/instagram-oauth': { graphBase: () => 'https://graph.facebook.com/v26.0' }, '@/services/social-connections': {}, '@/services/social-share': share });
  const r = await acct.postPageToInstagramAs({ token: 'T', igUserId: '1789', url: 'https://everymoment.in/samples', caption: 'Our samples', imageUrl: 'https://iad.microlink.io/s.jpeg' });
  assert.equal(r.url, 'https://www.instagram.com/p/ABC/');
  const create = new URLSearchParams(calls[0].init.body);
  assert.equal(create.get('image_url'), 'https://iad.microlink.io/s.jpeg');
  assert.equal(create.get('caption'), 'Our samples\n\n👉 https://everymoment.in/samples');
  assert.equal(calls[0].url, 'https://graph.facebook.com/v26.0/1789/media', 'uses the Unified login host');
  assert.equal(new URLSearchParams(calls.find((c) => c.url.endsWith('/media_publish')).init.body).get('creation_id'), 'C1');
});

test('posting: a processing error is reported and nothing is published', async () => {
  const { calls, deps } = fakeDeps((url, init) => {
    if (url.endsWith('/media') && init.method === 'POST') return json({ id: 'C2' });
    if (url.includes('/C2?')) return json({ status_code: 'ERROR' });
    throw new Error(url);
  });
  const acct = load('services/instagram-account.ts', { '@/lib/instagram-oauth': { graphBase: () => 'https://graph.facebook.com/v26.0' }, '@/services/social-connections': {}, '@/services/social-share': { deps, withLink: (c) => c } });
  await assert.rejects(acct.postPageToInstagramAs({ token: 'T', igUserId: '1', url: 'u', caption: 'c', imageUrl: 'i' }), /couldn't process/);
  assert.equal(calls.some((c) => c.url.endsWith('/media_publish')), false);
});

test('credentials: stored token is used as is (no renewal needed); missing connection gives a clear error', async () => {
  const mk = (creds) => load('services/instagram-account.ts', {
    '@/lib/instagram-oauth': { graphBase: () => 'x' },
    '@/services/social-connections': { getSocialCredentials: async () => creds },
    '@/services/social-share': { deps: {}, withLink: (c) => c },
  });
  assert.deepEqual({ ...(await mk({ token: 'SUAT', memberId: '1789', updatedAt: '2020-01-01T00:00:00Z', expiresAt: null }).instagramCredentials('u1')) }, { token: 'SUAT', igUserId: '1789' });
  const missing = await mk({ error: 'Connect Instagram first.' }).instagramCredentials('u1');
  assert.match(missing.error, /Connect Instagram/);
});

function connector({ connected = { linkedin: true, instagram: true }, igFails = false } = {}) {
  const posted = [];
  const mcp = load('services/everymoment-mcp.ts', {
    '@/services/oauth-server': { revokeFamily: async () => {} },
    '@/services/social-connections': {
      getSocialConnection: async (_u, p) => (connected[p] ? { displayName: p === 'instagram' ? '@asha' : 'Asha P', expired: false } : null),
      getSocialCredentials: async () => ({ token: 'li-token', memberId: 'm-asha' }),
    },
    '@/services/instagram-account': {
      instagramCredentials: async () => ({ token: 'ig-token', igUserId: '1789' }),
      postPageToInstagramAs: async (i) => { if (igFails) throw new Error('Instagram API error (HTTP 400): Only photo or video can be accepted as media type.'); posted.push(['instagram', i]); return { postId: 'M1', url: 'https://www.instagram.com/p/ABC/' }; },
    },
    '@/services/social-share': {
      checkShareUrl: (u) => (u.startsWith('https://everymoment.in/') ? { ok: true, url: u } : { ok: false, error: 'Only pages on everymoment.in can be shared.' }),
      isScreenshotUrl: (u) => u.startsWith('https://iad.microlink.io/'),
      readPagePreview: async (u) => ({ url: u, title: 'Samples', description: null, image: null }),
      takeScreenshot: async () => ({ url: 'https://iad.microlink.io/s.jpeg' }),
      postPageToLinkedIn: async (i) => { posted.push(['linkedin', i]); return { postId: 'p', url: 'https://www.linkedin.com/feed/update/p' }; },
    },
  });
  const ctx = { user: { userId: 'u-asha', displayName: 'Asha', familyId: 'f' }, siteUrl: 'https://everymoment.in' };
  const call = async (name, args = {}) => (await mcp.handleEveryMomentMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, ctx)).result;
  return { call, posted };
}

test('Claude: one share posts to LinkedIn AND Instagram, each as the signed-in person', async () => {
  const { call, posted } = connector();
  const r = await call('share_page', { url: 'https://everymoment.in/samples', caption: 'Our samples', screenshot_url: 'https://iad.microlink.io/s.jpeg' });
  assert.equal(r.isError, false);
  assert.match(r.content[0].text, /LinkedIn: posted — https:\/\/www.linkedin.com/);
  assert.match(r.content[0].text, /Instagram: posted — https:\/\/www.instagram.com\/p\/ABC\//);
  assert.equal(posted.find(([p]) => p === 'linkedin')[1].token, 'li-token');
  const ig = posted.find(([p]) => p === 'instagram')[1];
  assert.equal(ig.token, 'ig-token');
  assert.equal(ig.igUserId, '1789');
  assert.equal(ig.imageUrl, 'https://iad.microlink.io/s.jpeg');
});

test('Claude: only connected accounts by default; platforms picks; one failure does not block the other', async () => {
  const onlyLi = connector({ connected: { linkedin: true, instagram: false } });
  await onlyLi.call('share_page', { url: 'https://everymoment.in/samples', caption: 'x' });
  assert.deepEqual(onlyLi.posted.map(([p]) => p), ['linkedin']);

  const pick = connector();
  await pick.call('share_page', { url: 'https://everymoment.in/samples', caption: 'x', platforms: ['instagram'] });
  assert.deepEqual(pick.posted.map(([p]) => p), ['instagram']);

  const half = connector({ igFails: true });
  const r = await half.call('share_page', { url: 'https://everymoment.in/samples', caption: 'x' });
  assert.equal(r.isError, false, 'LinkedIn still went out');
  assert.match(r.content[0].text, /LinkedIn: posted/);
  assert.match(r.content[0].text, /Instagram: FAILED — (Error: )?Instagram API error/);

  const none = connector({ connected: { linkedin: false, instagram: false } });
  const n = await none.call('share_page', { url: 'https://everymoment.in/samples', caption: 'x' });
  assert.equal(n.isError, true);
  assert.match(n.content[0].text, /Connect them here: https:\/\/everymoment.in\/admin\/linkedin/);

  const status = await connector({ connected: { linkedin: true, instagram: false } }).call('everymoment_status');
  assert.match(status.content[0].text, /LinkedIn: connected as Asha P/);
  assert.match(status.content[0].text, /Instagram: not connected/);
});

test('dashboard: post to both; Instagram needs the screenshot', async () => {
  const posted = [];
  const actions = load('features/linkedin-share/actions.ts', {
    '@/services/admin-auth': { getCurrentAdmin: async () => ({ id: 'u1', role: 'client' }) },
    '@/services/social-share': {
      checkShareUrl: (u) => ({ ok: true, url: u }),
      isScreenshotUrl: (u) => u.startsWith('https://iad.microlink.io/'),
      readPagePreview: async (u) => ({ url: u, title: 'T', description: null, image: null }),
      takeScreenshot: async () => ({ url: 'https://iad.microlink.io/s.jpeg' }),
      postPageToLinkedIn: async (i) => { posted.push(['linkedin', i]); return { postId: 'p', url: 'https://li/p' }; },
    },
    '@/services/social-connections': { getSocialCredentials: async () => ({ token: 'li', memberId: 'm' }), deleteSocialConnection: async () => true },
    '@/services/instagram-account': {
      instagramCredentials: async () => ({ token: 'ig', igUserId: '9' }),
      postPageToInstagramAs: async (i) => { posted.push(['instagram', i]); return { postId: 'M', url: 'https://ig/p' }; },
    },
  });
  const ok = await actions.shareOnSocialAction({ url: 'https://everymoment.in/x', caption: 'Hi', screenshotUrl: 'https://iad.microlink.io/s.jpeg', platforms: ['linkedin', 'instagram'] });
  assert.equal(ok.success, true);
  assert.equal(JSON.stringify(ok.data.results.map((r) => [r.platform, r.ok, r.postUrl])), JSON.stringify([['linkedin', true, 'https://li/p'], ['instagram', true, 'https://ig/p']]));
  const noShot = await actions.shareOnSocialAction({ url: 'https://everymoment.in/x', caption: 'Hi', screenshotUrl: null, platforms: ['instagram'] });
  assert.match(noShot.error, /Instagram needs the screenshot/);
  assert.equal((await actions.disconnectSocialAction('instagram')).success, true);
  assert.equal((await actions.disconnectSocialAction('tiktok')).success, false);
});

test('Claude sign-in: Instagram alone is enough to Allow (no forced LinkedIn step)', async () => {
  const crypto = require('node:crypto');
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const oauth = {
    getClient: async () => ({ clientId: 'c1', redirectUris: ['http://localhost:1/callback'] }),
    redirectMatches: () => true,
    createAuthCode: async () => 'CODE1',
    OAUTH_SCOPE: 'everymoment',
  };
  const actions = load('features/oauth-consent/actions.ts', {
    '@/services/admin-auth': { getCurrentAdmin: async () => ({ id: 'u1', role: 'client', name: 'Asha' }) },
    '@/services/social-connections': { getSocialConnection: async (_u, p) => (p === 'instagram' ? { displayName: '@asha', expired: false } : null) },
    '@/services/oauth-server': oauth,
    '@/services/oauth-authorize': load('services/oauth-authorize.ts', { '@/services/oauth-server': oauth }),
  });
  const q = new URLSearchParams({ response_type: 'code', client_id: 'c1', redirect_uri: 'http://localhost:1/callback', code_challenge: challenge, code_challenge_method: 'S256', state: 's', ig_connected: '1' }).toString();
  const res = await actions.approveAuthorizationAction(q);
  assert.equal(new URL(res.redirectTo).searchParams.get('code'), 'CODE1');
});
