// ChatGPT app (MCP) Milestone 1: public tools, run in-process over the SDK's in-memory transport.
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
  vm.runInNewContext(src, { exports, console, URL, Date, Error, Buffer, require: (n) => (n === 'server-only' ? {} : n in mocks ? mocks[n] : n.startsWith('@modelcontextprotocol/') || n === 'zod' ? require(n) : (() => { throw Error(n); })()) });
  return exports;
}

const SITE = 'https://everymoment.in';
const catalog = load('lib/template-catalog.ts');
const rsvpTypes = load('types/rsvp.ts');
const rsvpConfig = load('lib/rsvp-config.ts', { '@/types/rsvp': rsvpTypes });
const templates = load('features/chatgpt-app/templates.ts', { '@/lib/template-catalog': catalog });
const errors = load('features/chatgpt-app/errors.ts');
const observability = load('features/chatgpt-app/observability.ts', { '@/features/chatgpt-app/errors': errors });
const requirements = load('features/chatgpt-app/requirements.ts', { '@/lib/rsvp-config': rsvpConfig, '@/lib/timezone': { DEFAULT_EVENT_TIMEZONE: 'Asia/Kolkata' } });
const serverModule = load('features/chatgpt-app/server.ts', {
  '@/features/chatgpt-app/errors': errors,
  '@/features/chatgpt-app/observability': observability,
  '@/features/chatgpt-app/requirements': requirements,
  '@/features/chatgpt-app/templates': templates,
});

const DEMO = [{ slug: 'demo-wedding-ananya-arjun', templateSlug: 'ivory-blush' }, { slug: 'demo-wedding-kabir-aditi', templateSlug: 'sacred-garden' }];

async function connect(demo = DEMO) {
  const server = serverModule.createWeddingMcpServer({ siteUrl: SITE, requestId: 'test', demoWeddings: async () => demo });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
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

test('initialize + tool discovery: three public tools, truthful read-only annotations, noauth', async () => {
  const client = await connect();
  assert.equal(client.getServerVersion().name, 'everymoment-wedding');
  assert.match(client.getInstructions(), /not available in ChatGPT yet/);
  const { tools } = JSON.parse(JSON.stringify(await client.listTools()));
  assert.deepEqual(tools.map((t) => t.name).sort(), ['get_wedding_creation_requirements', 'get_wedding_template', 'list_wedding_templates']);
  for (const tool of tools) {
    assert.deepEqual(
      { r: tool.annotations.readOnlyHint, d: tool.annotations.destructiveHint, o: tool.annotations.openWorldHint },
      { r: true, d: false, o: false },
      tool.name,
    );
    assert.deepEqual(tool._meta.securitySchemes, [{ type: 'noauth' }]);
    assert.ok(tool.description.length > 20);
    assert.equal(tool.inputSchema.additionalProperties, false, `${tool.name} input is strict`);
  }
});

test('list_wedding_templates: valid calls, style filter and pagination', async () => {
  const client = await connect();
  const all = await client.callTool({ name: 'list_wedding_templates', arguments: {} });
  assert.ok(!all.isError);
  assert.equal(all.structuredContent.templates.length, 3);
  assert.equal(all.structuredContent.nextCursor, null);
  const page1 = await client.callTool({ name: 'list_wedding_templates', arguments: { limit: 2 } });
  assert.equal(page1.structuredContent.templates.length, 2);
  assert.equal(page1.structuredContent.nextCursor, '2');
  const page2 = await client.callTool({ name: 'list_wedding_templates', arguments: { limit: 2, cursor: '2' } });
  assert.equal(page2.structuredContent.templates.length, 1);
  const formal = await client.callTool({ name: 'list_wedding_templates', arguments: { style: 'formal' } });
  assert.deepEqual(formal.structuredContent.templates.map((t) => t.id), ['emerald-vow']);
  // public output carries only the documented fields
  assert.deepEqual(Object.keys(all.structuredContent.templates[0]).sort(), ['available', 'description', 'highlights', 'id', 'name', 'previewImageUrl', 'previewUrl', 'style']);
});

test('list_wedding_templates: invalid input is rejected', async () => {
  const client = await connect();
  for (const args of [{ limit: 0 }, { limit: 21 }, { cursor: 'abc' }, { style: 'neon' }, { ownerId: 'x' }]) {
    const r = await client.callTool({ name: 'list_wedding_templates', arguments: args });
    assert.equal(r.isError, true, JSON.stringify(args));
  }
});

test('get_wedding_template: valid, unknown, private and malformed ids', async () => {
  const client = await connect();
  const ok = await client.callTool({ name: 'get_wedding_template', arguments: { templateId: 'sacred-garden' } });
  assert.ok(!ok.isError);
  assert.equal(ok.structuredContent.template.name, 'Sacred Garden');
  assert.equal(ok.structuredContent.nextStep.url, `${SITE}/wedding-websites/create`);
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
  const server = serverModule.createWeddingMcpServer({ siteUrl: SITE, requestId: 't', demoWeddings: async () => { throw new Error('SELECT secret FROM events'); } });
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
