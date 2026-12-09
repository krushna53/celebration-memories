const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks = {}) {
  const module = { exports: {} };
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(src, {
    module, exports: module.exports, URL, URLSearchParams, Buffer, process, Date, console: { log() {}, error() {} },
    require: (n) => (n === 'server-only' ? {} : n === 'node:crypto' ? require('node:crypto') : mocks[n] ?? (() => { throw new Error(`unexpected require ${n}`); })()),
  });
  return module.exports;
}

const sessions = load('services/claude-sessions.ts', { '@/lib/supabase/admin': { supabaseAdmin: () => { throw new Error('no db in tests'); } } });

test('login codes: readable format, typo-tolerant input, no look-alike characters', () => {
  assert.equal(sessions.normalizeLoginCode('abcd-2345'), 'ABCD2345');
  assert.equal(sessions.normalizeLoginCode(' ab cd 23 45 '), 'ABCD2345');
  assert.equal(sessions.normalizeLoginCode('ABCD-O123'), null, 'O and 1 are never used');
  assert.equal(sessions.normalizeLoginCode('ABC'), null);
  assert.equal(sessions.normalizeLoginCode(null), null);
  assert.equal(sessions.formatLoginCode('ABCD2345'), 'ABCD-2345');
  assert.notEqual(sessions.hashSessionId('s1'), 's1');
  assert.equal(sessions.hashSessionId('s1').length, 64);
});

function connector({ loggedIn = null, creds = { token: 'harshal-token', memberId: 'm-harshal' }, li = { displayName: 'Harshal P', expired: false } } = {}) {
  const calls = { started: [], posted: [], loggedOut: [] };
  const mcp = load('services/everymoment-mcp.ts', {
    '@/services/claude-sessions': {
      getSessionUser: async (sid) => (sid && loggedIn ? loggedIn : null),
      startLogin: async (sid) => { calls.started.push(sid); return { code: 'WXYZ-4821' }; },
      logoutSession: async (sid) => { calls.loggedOut.push(sid); },
    },
    '@/services/social-connections': {
      getSocialConnection: async () => li,
      getSocialCredentials: async () => creds,
    },
    '@/services/social-share': {
      checkShareUrl: (u) => (u.startsWith('https://everymoment.in/') ? { ok: true, url: u } : { ok: false, error: 'Only pages on everymoment.in can be shared.' }),
      isScreenshotUrl: (u) => u.startsWith('https://iad.microlink.io/'),
      readPagePreview: async (u) => ({ url: u, title: 'Samples', description: 'd', image: null }),
      takeScreenshot: async () => ({ url: 'https://iad.microlink.io/s.jpeg' }),
      postPageToLinkedIn: async (input) => { calls.posted.push(input); return { postId: 'urn:li:share:9', url: 'https://www.linkedin.com/feed/update/urn:li:share:9' }; },
    },
  });
  const call = async (name, args = {}, sessionId = 'session-A') =>
    (await mcp.handleEveryMomentMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { sessionId, siteUrl: 'https://everymoment.in' })).result;
  return { mcp, call, calls };
}

test('"everymoment login" gives a link + code and never asks for a password in chat', async () => {
  const { call, calls } = connector();
  const r = await call('everymoment_login');
  assert.equal(r.isError, false);
  assert.match(r.content[0].text, /https:\/\/everymoment.in\/claude\/connect\?code=WXYZ-4821/);
  assert.match(r.content[0].text, /Your code: WXYZ-4821/);
  assert.equal(calls.started[0], 'session-A');
});

test('nothing can be previewed or posted before logging in', async () => {
  const { call, calls } = connector({ loggedIn: null });
  for (const [tool, args] of [['preview_page', { url: 'https://everymoment.in/samples' }], ['share_page', { url: 'https://everymoment.in/samples', caption: 'hi' }]]) {
    const r = await call(tool, args);
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /everymoment login/);
  }
  assert.equal(calls.posted.length, 0);
  assert.match((await call('everymoment_status')).content[0].text, /Not logged in/);
});

test('a logged-in user posts to THEIR OWN LinkedIn with their own token', async () => {
  const { call, calls } = connector({ loggedIn: { userId: 'u-asha', displayName: 'Asha' }, creds: { token: 'asha-token', memberId: 'm-asha' } });
  const r = await call('share_page', { url: 'https://everymoment.in/samples', caption: 'Our sample sites', screenshot_url: 'https://iad.microlink.io/s.jpeg' });
  assert.equal(r.isError, false);
  assert.match(r.content[0].text, /Posted to your LinkedIn: https:\/\/www.linkedin.com\/feed\/update\/urn:li:share:9/);
  assert.equal(calls.posted[0].token, 'asha-token');
  assert.equal(calls.posted[0].author, 'urn:li:person:m-asha');
  assert.equal(calls.posted[0].screenshotUrl, 'https://iad.microlink.io/s.jpeg');
});

test('LinkedIn not connected: status and share give the connect link; already-logged-in login says so', async () => {
  const { call, calls } = connector({ loggedIn: { userId: 'u1', displayName: 'Ravi' }, li: null, creds: { error: 'Connect your LinkedIn account first.' } });
  assert.match((await call('everymoment_status')).content[0].text, /Logged in to EveryMoment as Ravi\.\nLinkedIn: not connected\. .*https:\/\/everymoment.in\/admin\/linkedin/);
  const r = await call('share_page', { url: 'https://everymoment.in/samples', caption: 'x' });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /Connect your LinkedIn account first\. Connect it here: https:\/\/everymoment.in\/admin\/linkedin/);
  assert.equal(calls.posted.length, 0);
  assert.match((await call('everymoment_login')).content[0].text, /Already logged in as Ravi/);
  assert.equal(calls.started.length, 0);
});

test('off-site links and foreign screenshots are refused; logout forgets the session', async () => {
  const { call, calls } = connector({ loggedIn: { userId: 'u1', displayName: 'Ravi' } });
  assert.match((await call('share_page', { url: 'https://evil.example/', caption: 'x' })).content[0].text, /Only pages on/);
  const r = await call('share_page', { url: 'https://everymoment.in/samples', caption: 'x', screenshot_url: 'http://169.254.169.254/' });
  assert.equal(r.isError, false, 'foreign screenshot ignored, a fresh one is taken');
  assert.equal(calls.posted[0].screenshotUrl, 'https://iad.microlink.io/s.jpeg');
  await call('everymoment_logout');
  assert.equal(calls.loggedOut[0], 'session-A');
});

test('instructions tell Claude never to ask for passwords', async () => {
  const { mcp } = connector();
  const init = await mcp.handleEveryMomentMessage({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { sessionId: null, siteUrl: 'x' });
  assert.match(init.result.instructions, /NEVER ask the user for their EveryMoment or LinkedIn password/);
  const list = await mcp.handleEveryMomentMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { sessionId: null, siteUrl: 'x' });
  assert.equal(JSON.stringify(list.result.tools.map((t) => t.name)), JSON.stringify(['everymoment_login', 'everymoment_status', 'everymoment_logout', 'preview_page', 'share_page']));
});
