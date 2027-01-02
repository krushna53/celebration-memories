// ChatGPT app (MCP): public tools (M1) and account linking (M2), run in-process over the SDK's in-memory transport.
// Run: node --test tests/chatgpt-app.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');

function load(file, mocks = {}) {
  const exports = {};
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(src, { exports, console, URL, URLSearchParams, Date, Error, Buffer, require: (n) => (n === 'server-only' ? {} : n in mocks ? mocks[n] : n.startsWith('@modelcontextprotocol/') || n === 'zod' ? require(n) : (() => { throw Error(n); })()) });
  return exports;
}

const SITE = 'https://everymoment.in';
const catalog = load('lib/template-catalog.ts');
const rsvpTypes = load('types/rsvp.ts');
const rsvpConfig = load('lib/rsvp-config.ts', { '@/types/rsvp': rsvpTypes });
const regional = load('lib/wedding-regional-themes.ts', { '@/lib/regional-invite/themes.json': { default: JSON.parse(fs.readFileSync('lib/regional-invite/themes.json', 'utf8')), __esModule: true } });
const gallery = load('features/weddings/preview-catalog.ts', { '@/features/client-access/wedding-fields': { PALACE_3D_OPENING: 'curtain-palace-3d' }, '@/features/invite-studio/lib/routes.mjs': { WI: '/weddings' }, '@/lib/wedding-regional-themes': regional });
const templates = load('features/chatgpt-app/templates.ts', { '@/lib/template-catalog': catalog, '@/features/weddings/preview-catalog': gallery });
const ALL = 2 + gallery.weddingWebsiteCatalog.length + gallery.weddingPreviewCatalog.length; // + Ivory Blush and Emerald Vow
const config = load('features/chatgpt-app/config.ts', { '@/lib/constants': { SITE_URL: SITE } });
const auth = load('features/chatgpt-app/auth.ts', { '@/features/chatgpt-app/config': config });
const errors = load('features/chatgpt-app/errors.ts', { '@/features/chatgpt-app/auth': auth });
const observability = load('features/chatgpt-app/observability.ts', { '@/features/chatgpt-app/errors': errors });
const requirements = load('features/chatgpt-app/requirements.ts', { '@/lib/rsvp-config': rsvpConfig, '@/lib/timezone': { DEFAULT_EVENT_TIMEZONE: 'Asia/Kolkata' } });
const serverModule = load('features/chatgpt-app/server.ts', {
  '@/features/chatgpt-app/errors': errors,
  '@/features/chatgpt-app/observability': observability,
  '@/features/chatgpt-app/requirements': requirements,
  '@/features/chatgpt-app/templates': templates,
  '@/features/chatgpt-app/config': config,
});

const DEMO = [{ slug: 'demo-wedding-ananya-arjun', templateSlug: 'ivory-blush' }, { slug: 'demo-wedding-kabir-aditi', templateSlug: 'sacred-garden' }];

const RESOURCE_METADATA = `${SITE}/.well-known/oauth-protected-resource/mcp`;
const deps = (demo) => ({
  siteUrl: SITE,
  requestId: 'test',
  demoWeddings: async () => demo,
  resourceMetadataUrl: RESOURCE_METADATA,
  accountSummary: async (userId) => (userId === USER_A ? { weddingCount: 2, otherEventCount: 1 } : { weddingCount: 0, otherEventCount: 0 }),
});

/** `authInfo` simulates what app/mcp/route.ts hands the server after verifying a Bearer token. */
async function connect(demo = DEMO, authInfo, overrides = {}) {
  const server = serverModule.createWeddingMcpServer({ ...deps(demo), ...overrides });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  if (authInfo) {
    const send = clientSide.send.bind(clientSide);
    clientSide.send = (message, options) => send(message, { ...options, authInfo });
  }
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  // the in-memory transport hands back objects built in the vm realm; copy them so deepEqual compares plain values
  const call = client.callTool.bind(client);
  client.callTool = async (params) => JSON.parse(JSON.stringify(await call(params)));
  return client;
}

test('only public wedding templates are listed — never private, card-only or other occasions', () => {
  const ids = templates.publicWeddingTemplateIds();
  assert.deepEqual([...ids].sort(), ['emerald-vow', 'ivory-blush', 'sacred-garden']);
  for (const t of catalog.TEMPLATE_CATALOG.filter((t) => t.access || t.requiresCardTheme)) {
    assert.equal(templates.findPublicWeddingTemplate(t.slug, SITE, DEMO), null, t.slug);
  }
  assert.equal(templates.findPublicWeddingTemplate('royal-gold', SITE, DEMO), null);
  assert.equal(templates.findPublicWeddingTemplate('humanos', SITE, DEMO), null);
});

test('preview links: a demo built in the design, else a section-stack demo re-rendered, never a borrowed Sacred Garden', () => {
  const url = (id, demos) => templates.findPublicWeddingTemplate(id, SITE, demos).previewUrl;
  assert.equal(url('sacred-garden', DEMO), `${SITE}/events/demo-wedding-kabir-aditi`);
  assert.equal(url('ivory-blush', DEMO), `${SITE}/events/demo-wedding-ananya-arjun`);
  assert.equal(url('emerald-vow', DEMO), `${SITE}/events/demo-wedding-ananya-arjun/preview/emerald-vow`);
  // Sacred Garden keeps its own content: another event re-rendered in it would show the design's default text
  assert.equal(url('sacred-garden', [DEMO[0]]), null);
  // and a Sacred Garden demo can't host other designs' previews
  assert.equal(url('emerald-vow', [DEMO[1]]), null);
  assert.equal(url('ivory-blush', []), null);
  assert.equal(templates.findPublicWeddingTemplate('ivory-blush', SITE, DEMO).previewImageUrl, `${SITE}/templates/ivory-blush.svg`);
});

test('initialize + tool discovery: public tools are noauth, the account tool needs OAuth; all read-only', async () => {
  const client = await connect();
  assert.equal(client.getServerVersion().name, 'everymoment-wedding');
  assert.match(client.getInstructions(), /not available in this chat yet/);
  const { tools } = JSON.parse(JSON.stringify(await client.listTools()));
  assert.deepEqual(tools.map((t) => t.name).sort(), ['get_my_everymoment_account', 'get_wedding_creation_requirements', 'get_wedding_template', 'list_wedding_templates']);
  for (const tool of tools) {
    const scheme = tool.name === 'get_my_everymoment_account' ? [{ type: 'oauth2', scopes: ['email'] }] : [{ type: 'noauth' }];
    assert.deepEqual(
      { r: tool.annotations.readOnlyHint, d: tool.annotations.destructiveHint, o: tool.annotations.openWorldHint },
      { r: true, d: false, o: false },
      tool.name,
    );
    assert.deepEqual(tool._meta.securitySchemes, scheme, tool.name);
    assert.equal(tool.annotations.title, tool.title, `${tool.name}: Claude's directory reads the title from the annotations`);
    assert.ok(tool.description.length > 20);
    assert.equal(tool.inputSchema.additionalProperties, false, `${tool.name} input is strict`);
  }
});

test('the Claude address (/mcp/weddings) offers only the public tools and never asks for an account', async () => {
  const client = await connect(DEMO, undefined, { accountSummary: null });
  const { tools } = JSON.parse(JSON.stringify(await client.listTools()));
  assert.deepEqual(tools.map((t) => t.name).sort(), ['get_wedding_creation_requirements', 'get_wedding_template', 'list_wedding_templates']);
  for (const tool of tools) assert.deepEqual(tool._meta.securitySchemes, [{ type: 'noauth' }], tool.name);
  assert.match(client.getInstructions(), /designs and explain what details a wedding page needs\. It needs no account\./);
  assert.doesNotMatch(JSON.stringify(tools) + client.getInstructions(), /ChatGPT/);
  const list = await client.callTool({ name: 'list_wedding_templates', arguments: {} });
  assert.equal(list.structuredContent.templates.length, ALL);
});

test('list_wedding_templates: valid calls, style filter and pagination', async () => {
  const client = await connect();
  const all = await client.callTool({ name: 'list_wedding_templates', arguments: {} });
  assert.ok(!all.isError);
  assert.equal(all.structuredContent.templates.length, ALL);
  assert.equal(all.structuredContent.nextCursor, null);
  const page1 = await client.callTool({ name: 'list_wedding_templates', arguments: { limit: 2 } });
  assert.equal(page1.structuredContent.templates.length, 2);
  assert.equal(page1.structuredContent.nextCursor, '2');
  const page2 = await client.callTool({ name: 'list_wedding_templates', arguments: { limit: 2, cursor: String(ALL - 1) } });
  assert.equal(page2.structuredContent.templates.length, 1);
  assert.equal(page2.structuredContent.nextCursor, null);
  const formal = await client.callTool({ name: 'list_wedding_templates', arguments: { style: 'formal' } });
  assert.deepEqual(formal.structuredContent.templates.map((t) => t.id).sort(), ['christian-elegance', 'emerald-vow']);
  // public output carries only the documented fields
  assert.deepEqual(Object.keys(all.structuredContent.templates[0]).sort(), ['available', 'createUrl', 'description', 'highlights', 'id', 'name', 'previewImageUrl', 'previewUrl', 'style']);
});

test('every design of the website gallery is listed once, with its links in the text too', async () => {
  const client = await connect();
  const r = await client.callTool({ name: 'list_wedding_templates', arguments: {} });
  const ids = r.structuredContent.templates.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const { slug } of [...gallery.weddingWebsiteCatalog, ...gallery.weddingPreviewCatalog]) assert.ok(ids.includes(slug), slug);
  for (const t of r.structuredContent.templates) {
    assert.ok(r.content[0].text.includes(t.createUrl) && r.content[0].text.includes(t.name), t.id);
    assert.ok(t.description.length > 20, t.id);
    assert.ok(fs.existsSync(`public${new URL(t.previewImageUrl).pathname}`), t.previewImageUrl);
  }
  const phulkari = r.structuredContent.templates.find((t) => t.id === 'punjabi-phulkari');
  assert.equal(phulkari.createUrl, `${SITE}/events/wedding/edit?weddingTheme=phulkari&openingStyle=curtain-phulkari&coupleCaricature=theme-default`);
});

test('list_wedding_templates: invalid input is rejected', async () => {
  const client = await connect();
  for (const args of [{ limit: 0 }, { limit: 41 }, { cursor: 'abc' }, { style: 'neon' }, { ownerId: 'x' }]) {
    const r = await client.callTool({ name: 'list_wedding_templates', arguments: args });
    assert.equal(r.isError, true, JSON.stringify(args));
  }
});

test('get_wedding_template: valid, unknown, private and malformed ids', async () => {
  const client = await connect();
  const ok = await client.callTool({ name: 'get_wedding_template', arguments: { templateId: 'sacred-garden' } });
  assert.ok(!ok.isError);
  assert.equal(ok.structuredContent.template.name, 'Sacred Garden');
  assert.equal(ok.structuredContent.nextStep.url, `${SITE}/weddings/websites/create?design=sacred-garden`);
  for (const templateId of ['nope', 'humanos', 'royal-gold']) {
    const r = await client.callTool({ name: 'get_wedding_template', arguments: { templateId } });
    assert.equal(r.isError, true, templateId);
    assert.equal(r.structuredContent.error.code, 'NOT_FOUND');
  }
  for (const args of [{}, { templateId: '../etc' }, { templateId: 'x'.repeat(65) }]) {
    const r = await client.callTool({ name: 'get_wedding_template', arguments: args });
    assert.equal(r.isError, true, JSON.stringify(args));
  }
});

test('get_wedding_creation_requirements matches the app rules', async () => {
  const client = await connect();
  const r = await client.callTool({ name: 'get_wedding_creation_requirements', arguments: {} });
  assert.ok(!r.isError);
  const req = r.structuredContent;
  assert.deepEqual(req.required.map((f) => f.field), ['groom', 'bride', 'date']);
  assert.deepEqual(req.rsvp.builtInFields.map((f) => f.field), [...rsvpConfig.BUILT_IN_FIELDS]);
  assert.equal(req.rsvp.customQuestions.max, rsvpConfig.MAX_QUESTIONS);
  assert.equal(req.account.required, true);
  const extra = await client.callTool({ name: 'get_wedding_creation_requirements', arguments: { userId: 'x' } });
  assert.equal(extra.isError, true);
});

test('an unexpected failure becomes a safe INTERNAL_ERROR, without leaking the message', async () => {
  const server = serverModule.createWeddingMcpServer({ ...deps(DEMO), demoWeddings: async () => { throw new Error('SELECT secret FROM events'); } });
  const [c, s] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(s), client.connect(c)]);
  const r = await client.callTool({ name: 'list_wedding_templates', arguments: {} });
  assert.equal(r.isError, true);
  assert.equal(r.structuredContent.error.code, 'INTERNAL_ERROR');
  assert.doesNotMatch(JSON.stringify(r), /SELECT|secret/);
});

test('rate limiter allows the limit per minute, then blocks until the window resets', () => {
  const allow = observability.createRateLimiter(2);
  assert.equal(allow('ip', 0), true);
  assert.equal(allow('ip', 1), true);
  assert.equal(allow('ip', 2), false);
  assert.equal(allow('other', 2), true);
  assert.equal(allow('ip', 60_001), true);
});

// ---- M2: account linking -------------------------------------------------

const USER_A = '0a000000-0000-4000-8000-00000000000a';
const USER_B = '0b000000-0000-4000-8000-00000000000b';
const ISSUER = 'https://ref.supabase.co/auth/v1';
const NOW = 1_800_000_000_000;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims, alg = 'HS256') => `${b64({ alg, typ: 'JWT' })}.${b64(claims)}.c2ln`;
const claimsFor = (sub, extra = {}) => ({ iss: ISSUER, sub, aud: 'authenticated', role: 'authenticated', exp: NOW / 1000 + 600, client_id: 'chatgpt-client', email: 'a@x.test', ...extra });

/** Fake Supabase Auth: accepts only tokens in `valid` (a token -> user map). */
function verifyDeps({ valid = {}, clients = { 'chatgpt-client': ['https://chatgpt.com/connector_platform_oauth_redirect'] }, clientIds = [] } = {}) {
  return {
    issuer: ISSUER,
    now: () => NOW,
    getUser: async (token) => valid[token] ?? null,
    clientRedirectUris: async (id) => clients[id] ?? null,
    trusted: { clientIds, redirectOrigins: ['https://chatgpt.com'] },
  };
}

test('a valid ChatGPT OAuth token resolves to its own account', async () => {
  const token = jwt(claimsFor(USER_A));
  const r = await auth.verifyAccessToken(token, verifyDeps({ valid: { [token]: { id: USER_A, email: 'a@x.test', isAnonymous: false } } }));
  assert.equal(r.ok, true);
  assert.deepEqual({ ...r.caller }, { userId: USER_A, email: 'a@x.test', clientId: 'chatgpt-client' });
});

test('tokens are refused: wrong issuer, expired, website session, anonymous, malformed, oversized', async () => {
  const cases = {
    issuer: claimsFor(USER_A, { iss: 'https://evil.supabase.co/auth/v1' }),
    expired: claimsFor(USER_A, { exp: NOW / 1000 - 1 }),
    not_oauth: claimsFor(USER_A, { client_id: undefined }),
    role: claimsFor(USER_A, { is_anonymous: true }),
  };
  for (const [reason, claims] of Object.entries(cases)) {
    const token = jwt(claims);
    // even if Supabase would accept it, the claim checks refuse it first
    const r = await auth.verifyAccessToken(token, verifyDeps({ valid: { [token]: { id: USER_A, email: null, isAnonymous: false } } }));
    assert.deepEqual({ ...r }, { ok: false, reason }, reason);
  }
  for (const token of ['', 'not-a-jwt', 'a.b.c', 'x'.repeat(9000)]) {
    assert.equal((await auth.verifyAccessToken(token, verifyDeps())).ok, false, token.slice(0, 10));
  }
});

test('a forged, revoked or expired-at-Supabase token is refused even with good-looking claims', async () => {
  const token = jwt(claimsFor(USER_A));
  const r = await auth.verifyAccessToken(token, verifyDeps({ valid: {} }));
  assert.deepEqual({ ...r }, { ok: false, reason: 'rejected' });
});

test('user A cannot pass as user B: the token subject must match the user Supabase verified', async () => {
  const token = jwt(claimsFor(USER_B));
  const r = await auth.verifyAccessToken(token, verifyDeps({ valid: { [token]: { id: USER_A, email: 'a@x.test', isAnonymous: false } } }));
  assert.deepEqual({ ...r }, { ok: false, reason: 'rejected' });
});

test('only ChatGPT (or an allowlisted client) is trusted', async () => {
  const user = { id: USER_A, email: null, isAnonymous: false };
  const clients = {
    'chatgpt-client': ['https://chatgpt.com/connector_platform_oauth_redirect'],
    'evil-client': ['https://evil.example/callback'],
    'mixed-client': ['https://chatgpt.com/cb', 'https://evil.example/cb'],
    'own-client': ['https://everymoment.in/cb'],
  };
  for (const [client, expected] of [['chatgpt-client', true], ['evil-client', false], ['mixed-client', false], ['unknown-client', false], ['own-client', false]]) {
    const token = jwt(claimsFor(USER_A, { client_id: client }));
    const r = await auth.verifyAccessToken(token, verifyDeps({ valid: { [token]: user }, clients }));
    assert.equal(r.ok, expected, client);
  }
  const token = jwt(claimsFor(USER_A, { client_id: 'own-client' }));
  const allowlisted = await auth.verifyAccessToken(token, verifyDeps({ valid: { [token]: user }, clients, clientIds: ['own-client'] }));
  assert.equal(allowlisted.ok, true);
});

test('trusted redirects must be https on an exact allowed origin', () => {
  const ok = (u) => config.isTrustedRedirect(u, ['https://chatgpt.com']);
  assert.equal(ok('https://chatgpt.com/connector/oauth/abc'), true);
  for (const u of ['http://chatgpt.com/x', 'https://chatgpt.com.evil.example/x', 'https://evil.example/https://chatgpt.com', 'javascript:alert(1)', 'not a url']) assert.equal(ok(u), false, u);
});

test('account tool without a linked account asks ChatGPT to connect (mcp/www_authenticate)', async () => {
  const client = await connect();
  const r = await client.callTool({ name: 'get_my_everymoment_account', arguments: {} });
  assert.equal(r.isError, true);
  assert.equal(r.structuredContent.error.code, 'AUTH_REQUIRED');
  const [challenge] = r._meta['mcp/www_authenticate'];
  assert.match(challenge, /^Bearer resource_metadata="https:\/\/everymoment\.in\/\.well-known\/oauth-protected-resource\/mcp", error="insufficient_scope"/);
});

test('account tool scopes results to the verified caller only', async () => {
  const a = await connect(DEMO, { token: 't', clientId: 'chatgpt-client', scopes: [], extra: { userId: USER_A, email: 'a@x.test' } });
  const ra = await a.callTool({ name: 'get_my_everymoment_account', arguments: {} });
  assert.ok(!ra.isError);
  assert.deepEqual(ra.structuredContent, { email: 'a@x.test', weddingCount: 2, otherEventCount: 1, manageUrl: `${SITE}/admin` });
  const b = await connect(DEMO, { token: 't', clientId: 'chatgpt-client', scopes: [], extra: { userId: USER_B, email: 'b@x.test' } });
  const rb = await b.callTool({ name: 'get_my_everymoment_account', arguments: {} });
  assert.equal(rb.structuredContent.weddingCount, 0);
  // the model can't pick whose account to read
  const spoof = await b.callTool({ name: 'get_my_everymoment_account', arguments: { userId: USER_A } });
  assert.equal(spoof.isError, true);
});

// ---- Event Mailer's Claude connector: same OAuth server, separate trust --------

function loadWithEnv(file, mocks, env) {
  const exports = {};
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(src, { exports, URL, process: { env }, require: (n) => (n in mocks ? mocks[n] : (() => { throw Error(n); })()) });
  return exports;
}
const mailerOauth = (env = {}) => {
  const cfg = loadWithEnv('features/chatgpt-app/config.ts', { '@/lib/constants': { SITE_URL: SITE } }, env);
  return loadWithEnv('features/mailer/mcp-oauth.ts', { '@/features/chatgpt-app/config': cfg, '@/lib/constants': { SITE_URL: SITE } }, env);
};

test('mailer connector: metadata points at /api/mcp; Claude is trusted by default, ChatGPT is not', () => {
  const m = mailerOauth();
  assert.equal(m.MAILER_MCP_URL, `${SITE}/api/mcp`);
  assert.equal(m.MAILER_RESOURCE_METADATA_URL, `${SITE}/.well-known/oauth-protected-resource/api/mcp`);
  assert.deepEqual([...m.mailerTrustedClientConfig().redirectOrigins], ['https://claude.ai', 'https://claude.com']);
});

test('consent: each request is for exactly one app, and anything else cannot be allowed', () => {
  const m = mailerOauth();
  assert.equal(m.consentAppFor('x', 'https://claude.ai/api/mcp/auth_callback'), 'mailer');
  assert.equal(m.consentAppFor('x', 'https://claude.com/api/mcp/auth_callback'), 'mailer');
  assert.equal(m.consentAppFor('x', 'https://chatgpt.com/connector_platform_oauth_redirect'), 'chatgpt');
  for (const bad of ['https://evil.example/cb', 'http://claude.ai/api/mcp/auth_callback', 'https://claude.ai.evil.example/cb', 'http://localhost:3000/cb', 'not a url']) {
    assert.equal(m.consentAppFor('x', bad), null, bad);
  }
  assert.equal(mailerOauth({ MAILER_MCP_OAUTH_CLIENT_IDS: 'desk-1' }).consentAppFor('desk-1', 'http://localhost:5555/cb'), 'mailer');
});

test('tokens do not cross over: a ChatGPT token fails the Mailer check, a Claude token fails the ChatGPT check', async () => {
  const user = { id: USER_A, email: null, isAnonymous: false };
  const clients = { 'chatgpt-client': ['https://chatgpt.com/connector_platform_oauth_redirect'], 'claude-client': ['https://claude.ai/api/mcp/auth_callback'] };
  const mailerTrust = { clientIds: [], redirectOrigins: [...mailerOauth().mailerTrustedClientConfig().redirectOrigins] };
  const check = async (client, trusted) => {
    const token = jwt(claimsFor(USER_A, { client_id: client }));
    return (await auth.verifyAccessToken(token, { ...verifyDeps({ valid: { [token]: user }, clients }), trusted })).ok;
  };
  assert.equal(await check('claude-client', mailerTrust), true);
  assert.equal(await check('chatgpt-client', mailerTrust), false);
  assert.equal(await check('claude-client', verifyDeps().trusted), false);
  assert.equal(await check('chatgpt-client', verifyDeps().trusted), true);
});
