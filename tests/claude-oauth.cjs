const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ts = require('typescript');

// ── Tiny in-memory Firestore (only what the code uses) ──
function fakeFirestore() {
  const data = new Map(); // "collection/id" -> object
  const ref = (col, id) => ({
    id, _key: `${col}/${id}`,
    get: async () => { const v = data.get(`${col}/${id}`); const snap = v === undefined ? undefined : structuredClone(v); return { exists: v !== undefined, data: () => structuredClone(snap) }; },
    set: async (v) => { data.set(`${col}/${id}`, structuredClone(v)); },
    delete: async () => { data.delete(`${col}/${id}`); },
  });
  const db = {
    _data: data,
    collection: (col) => ({
      doc: (id) => ref(col, id),
      where: (field, op, value) => ({
        get: async () => ({ docs: [...data.entries()].filter(([k, v]) => k.startsWith(`${col}/`) && v[field] === value).map(([k]) => ({ ref: ref(col, k.slice(col.length + 1)) })) }),
      }),
    }),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), delete: (r) => { data.delete(r._key); }, set: (r, v) => { data.set(r._key, structuredClone(v)); } }),
  };
  return db;
}


// ── Tiny in-memory Supabase (only the calls oauth-server uses) ──
function fakeSupabase() {
  const tables = {};
  const rows = (t) => (tables[t] ??= []);
  function builder(table) {
    const filters = [];
    let op = 'select';
    let payload = null;
    const run = () => {
      const match = (r) => filters.every(([k, v]) => r[k] === v);
      if (op === 'insert') {
        for (const r of payload) {
          if (rows(table).some((x) => (x.id ?? x.client_id) === (r.id ?? r.client_id))) return { data: null, error: { message: 'duplicate key' } };
        }
        rows(table).push(...payload.map((r) => structuredClone(r)));
        return { data: null, error: null };
      }
      if (op === 'delete') {
        const hit = rows(table).filter(match);
        tables[table] = rows(table).filter((r) => !match(r));
        return { data: structuredClone(hit), error: null };
      }
      return { data: structuredClone(rows(table).filter(match)), error: null };
    };
    const b = {
      insert(v) { op = 'insert'; payload = Array.isArray(v) ? v : [v]; return b; },
      delete() { op = 'delete'; return b; },
      select() { return b; },
      eq(k, v) { filters.push([k, v]); return b; },
      maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error }; },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    return b;
  }
  return { _tables: tables, from: builder };
}

function load(file, mocks = {}) {
  const module = { exports: {} };
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(src, {
    module, exports: module.exports, URL, URLSearchParams, Buffer, process, Date, structuredClone, console: { log() {}, error() {} },
    require: (n) => (n === 'server-only' ? {} : n === 'node:crypto' ? crypto : mocks[n] ?? (() => { throw new Error(`unexpected require ${n}`); })()),
  });
  return module.exports;
}

let db;
let sb;
let oauth;
beforeEach(() => {
  db = fakeFirestore();
  sb = fakeSupabase();
  oauth = load('services/oauth-server.ts', { '@/lib/supabase/admin': { supabaseAdmin: () => sb } });
});

const verifier = crypto.randomBytes(32).toString('base64url');
const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');

async function loginOnce(redirectUri = 'http://localhost:54123/callback') {
  const client = await oauth.registerClient({ redirectUris: ['http://localhost:33418/callback'], clientName: 'Claude Code' });
  const code = await oauth.createAuthCode({ clientId: client.clientId, userId: 'u-asha', displayName: 'Asha', redirectUri, codeChallenge: challenge, scope: 'everymoment', resource: null });
  const grant = await oauth.exchangeAuthCode({ code, clientId: client.clientId, redirectUri, codeVerifier: verifier });
  return { client, code, grant };
}

test('registration accepts https and localhost callbacks only', async () => {
  assert.ok((await oauth.registerClient({ redirectUris: ['https://claude.ai/api/mcp/auth_callback'], clientName: 'Claude' })).clientId);
  assert.ok((await oauth.registerClient({ redirectUris: ['http://localhost:33418/callback'] })).clientId);
  for (const bad of [['http://evil.example/cb'], ['javascript:alert(1)'], [], 'x']) {
    assert.ok('error' in (await oauth.registerClient({ redirectUris: bad })), JSON.stringify(bad));
  }
});

test('log in once: code + PKCE → tokens; the pass works; stored only as hashes', async () => {
  const { grant } = await loginOnce();
  assert.equal(grant.ok, true);
  const t = grant.tokens;
  assert.equal(t.token_type, 'Bearer');
  assert.ok(t.access_token && t.refresh_token);
  const who = await oauth.verifyAccessToken(t.access_token);
  assert.equal(who.userId, 'u-asha');
  assert.equal(who.displayName, 'Asha');
  const dump = JSON.stringify(sb._tables);
  assert.ok(!dump.includes(t.access_token) && !dump.includes(t.refresh_token), 'tokens are not stored in plain text');
  assert.equal(db._data.size, 0, 'logins are not stored in Firebase');
});

test('Claude Code’s changing local port is accepted, a different host is not', async () => {
  const client = await oauth.registerClient({ redirectUris: ['http://localhost:33418/callback'] });
  assert.equal(oauth.redirectMatches(client, 'http://localhost:60001/callback'), true);
  assert.equal(oauth.redirectMatches(client, 'http://localhost:60001/other'), false);
  assert.equal(oauth.redirectMatches(client, 'http://127.0.0.2:60001/callback'), false);
  const web = await oauth.registerClient({ redirectUris: ['https://claude.ai/api/mcp/auth_callback'] });
  assert.equal(oauth.redirectMatches(web, 'https://claude.ai/api/mcp/auth_callback'), true);
  assert.equal(oauth.redirectMatches(web, 'https://claude.ai.evil.example/api/mcp/auth_callback'), false);
});

test('codes work once, need the right PKCE verifier, client and redirect', async () => {
  const { client, code } = await loginOnce();
  const again = await oauth.exchangeAuthCode({ code, clientId: client.clientId, redirectUri: 'http://localhost:54123/callback', codeVerifier: verifier });
  assert.equal(again.ok, false, 'second use fails');

  const c2 = await oauth.createAuthCode({ clientId: client.clientId, userId: 'u', displayName: null, redirectUri: 'http://localhost:1/callback', codeChallenge: challenge, scope: 'everymoment', resource: null });
  assert.equal((await oauth.exchangeAuthCode({ code: c2, clientId: client.clientId, redirectUri: 'http://localhost:1/callback', codeVerifier: 'x'.repeat(43) })).ok, false, 'wrong verifier');
  const c3 = await oauth.createAuthCode({ clientId: client.clientId, userId: 'u', displayName: null, redirectUri: 'http://localhost:1/callback', codeChallenge: challenge, scope: 'everymoment', resource: null });
  assert.equal((await oauth.exchangeAuthCode({ code: c3, clientId: 'someone-else', redirectUri: 'http://localhost:1/callback', codeVerifier: verifier })).ok, false, 'wrong client');
});

test('silent renewal rotates the refresh token; logout ends everything', async () => {
  const { client, grant } = await loginOnce();
  const r1 = await oauth.refreshTokens({ refreshToken: grant.tokens.refresh_token, clientId: client.clientId });
  assert.equal(r1.ok, true);
  assert.equal((await oauth.refreshTokens({ refreshToken: grant.tokens.refresh_token, clientId: client.clientId })).ok, false, 'old refresh token no longer works');
  const who = await oauth.verifyAccessToken(r1.tokens.access_token);
  assert.equal(who.userId, 'u-asha');

  await oauth.revokeFamily(who.familyId);
  assert.equal(await oauth.verifyAccessToken(r1.tokens.access_token), null);
  assert.equal(await oauth.verifyAccessToken(grant.tokens.access_token), null);
  assert.equal((await oauth.refreshTokens({ refreshToken: r1.tokens.refresh_token, clientId: client.clientId })).ok, false);
});

test('expired passes are refused', async () => {
  const { grant } = await loginOnce();
  for (const r of sb._tables.oauth_tokens) r.expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal(await oauth.verifyAccessToken(grant.tokens.access_token), null);
});

test('LinkedIn tokens in Firebase are encrypted and read back for posting', async () => {
  process.env.SOCIAL_TOKEN_KEY = 'k'.repeat(40);
  const conns = load('services/social-connections.ts', {
    '@/lib/firebase-admin': { firestore: () => db },
    '@/lib/token-crypto': load('lib/token-crypto.ts'),
  });
  assert.equal((await conns.saveSocialConnection({ userId: 'u-asha', provider: 'linkedin', memberId: 'm1', displayName: 'Asha', accessToken: 'AQX-secret', scopes: 'w_member_social', expiresInSeconds: 5184000 })).success, true);
  assert.ok(!JSON.stringify([...db._data.values()]).includes('AQX-secret'), 'token encrypted at rest');
  const creds = await conns.getSocialCredentials('u-asha', 'linkedin');
  assert.equal(creds.token, 'AQX-secret');
  assert.equal(creds.memberId, 'm1');
  assert.equal((await conns.getSocialConnection('u-asha', 'linkedin')).expired, false);
  assert.equal(await conns.deleteSocialConnection('u-asha', 'linkedin'), true);
  assert.match((await conns.getSocialCredentials('u-asha', 'linkedin')).error, /Connect your LinkedIn/);
});

function consent({ admin = { id: 'u-asha', role: 'client', name: 'Asha', email: 'a@x.in' }, linkedIn = { displayName: 'Asha P', expired: false } } = {}) {
  return load('features/oauth-consent/actions.ts', {
    '@/services/admin-auth': { getCurrentAdmin: async () => admin },
    '@/services/social-connections': { getSocialConnection: async () => linkedIn },
    '@/services/oauth-server': oauth,
    '@/services/oauth-authorize': load('services/oauth-authorize.ts', { '@/services/oauth-server': oauth }),
  });
}

async function authorizeQuery() {
  const client = await oauth.registerClient({ redirectUris: ['http://localhost:33418/callback'], clientName: 'Claude Code' });
  return { client, query: new URLSearchParams({ response_type: 'code', client_id: client.clientId, redirect_uri: 'http://localhost:40111/callback', code_challenge: challenge, code_challenge_method: 'S256', state: 'st-1' }).toString() };
}

test('Allow: LinkedIn not connected → goes to LinkedIn first and comes back to finish', async () => {
  const { query } = await authorizeQuery();
  const res = await consent({ linkedIn: null }).approveAuthorizationAction(query);
  assert.equal(res.success, true);
  const u = new URL(res.redirectTo, 'https://everymoment.in');
  assert.equal(u.pathname, '/api/linkedin/connect');
  assert.match(u.searchParams.get('returnTo'), /^\/oauth\/authorize\?.*&approve=1$/);
  const li = load('lib/linkedin-oauth.ts', { '@/services/social-share': { deps: {} } });
  assert.equal(li.safeReturnTo(u.searchParams.get('returnTo')), u.searchParams.get('returnTo'), 'LinkedIn connect will come back here');
});

test('Allow: LinkedIn connected → Claude gets a code that logs in as this user', async () => {
  const { client, query } = await authorizeQuery();
  const res = await consent().approveAuthorizationAction(query);
  const u = new URL(res.redirectTo);
  assert.equal(u.origin + u.pathname, 'http://localhost:40111/callback');
  assert.equal(u.searchParams.get('state'), 'st-1');
  const grant = await oauth.exchangeAuthCode({ code: u.searchParams.get('code'), clientId: client.clientId, redirectUri: 'http://localhost:40111/callback', codeVerifier: verifier });
  assert.equal((await oauth.verifyAccessToken(grant.tokens.access_token)).userId, 'u-asha');
});

test('Allow is refused when signed out, for other roles, or with a tampered redirect', async () => {
  const { query } = await authorizeQuery();
  assert.equal((await consent({ admin: null }).approveAuthorizationAction(query)).success, false);
  assert.equal((await consent({ admin: { id: 'x', role: 'organizer' } }).approveAuthorizationAction(query)).success, false);
  const tampered = query.replace(encodeURIComponent('http://localhost:40111/callback'), encodeURIComponent('https://evil.example/cb'));
  assert.equal((await consent().approveAuthorizationAction(tampered)).success, false);
  const noPkce = new URLSearchParams(query); noPkce.delete('code_challenge');
  assert.equal((await consent().approveAuthorizationAction(noPkce.toString())).success, false);
});

test('connector: posts to the signed-in person’s own LinkedIn; logout revokes the pass', async () => {
  const posted = [];
  const revoked = [];
  const mcp = load('services/everymoment-mcp.ts', {
    '@/services/oauth-server': { revokeFamily: async (f) => revoked.push(f) },
    '@/services/social-connections': { getSocialConnection: async (_u, p) => (p === 'linkedin' ? { displayName: 'Asha P', expired: false } : null), getSocialCredentials: async () => ({ token: 'asha-token', memberId: 'm-asha' }) },
    '@/services/instagram-account': { instagramCredentials: async () => ({ error: 'not connected' }), postPageToInstagramAs: async () => { throw new Error('not used'); } },
    '@/services/social-share': {
      checkShareUrl: (u) => (u.startsWith('https://everymoment.in/') ? { ok: true, url: u } : { ok: false, error: 'Only pages on everymoment.in can be shared.' }),
      isScreenshotUrl: (u) => u.startsWith('https://iad.microlink.io/'),
      readPagePreview: async (u) => ({ url: u, title: 'Samples', description: null, image: null }),
      takeScreenshot: async () => ({ url: 'https://iad.microlink.io/s.jpeg' }),
      postPageToLinkedIn: async (i) => { posted.push(i); return { postId: 'p', url: 'https://www.linkedin.com/feed/update/p' }; },
    },
  });
  const ctx = { user: { userId: 'u-asha', displayName: 'Asha', familyId: 'fam1' }, siteUrl: 'https://everymoment.in' };
  const call = async (name, args = {}) => (await mcp.handleEveryMomentMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, ctx)).result;

  assert.match((await call('everymoment_status')).content[0].text, /Signed in to EveryMoment as Asha\.\nLinkedIn: connected as Asha P/);
  const r = await call('share_page', { url: 'https://everymoment.in/samples', caption: 'Our samples' });
  assert.equal(r.isError, false);
  assert.equal(posted[0].token, 'asha-token');
  assert.equal(posted[0].author, 'urn:li:person:m-asha');
  await call('everymoment_logout');
  assert.equal(revoked[0], 'fam1');
  const list = await mcp.handleEveryMomentMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, ctx);
  assert.equal(JSON.stringify(list.result.tools.map((t) => t.name)), JSON.stringify(['everymoment_status', 'everymoment_logout', 'preview_page', 'share_page']));
});
