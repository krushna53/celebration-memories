/* eslint-disable @typescript-eslint/no-require-imports */
// AI Marketing Manager: page scan, connector rules. Run with: node --test tests/marketing-manager.cjs
// The database gates are tested in tests/marketing-manager-db.mjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
function load(rel) {
  const file = path.join(root, `${rel}.ts`);
  const m = new Module(file);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  const req = m.require.bind(m);
  m.require = (name) => (name.startsWith('@/') ? load(name.slice(2)) : req(name));
  m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, fileName: file }).outputText, file);
  return m.exports;
}
const scan = load('supabase/functions/product-discovery/scan');
const { handleMarketingMessage, MARKETING_TOOLS, MarketingToolError } = load('lib/marketing/mcp');
const { pageText } = load('lib/marketing/page-text');
const ORIGIN = 'https://everymoment.in';

test('the scan leaves customers, legal pages and other sites out', () => {
  const urls = ['/', '/online-rsvp', '/events', '/events/a-real-family', '/wedding/riya-and-dev', '/wedding/webpages/jay-prisha', '/privacy'].map((p) => ORIGIN + p);
  const xml = [...urls, 'https://example.com/x'].map((u) => `<url><loc>${u}</loc></url>`).join('');
  assert.deepEqual(scan.pagesFromSitemap(xml, ORIGIN).map(scan.pageKey), ['/', '/online-rsvp', '/events', '/wedding/webpages/jay-prisha']);
});

test('a page counts as changed for its content, not for scripts or the menu', async () => {
  const page = (h1, extra = '') => `<title>T</title><meta name="description" content="It's &amp; more"><nav>${extra}</nav><h1>${h1}</h1><h2>One</h2><p>From ₹ 499</p><script>${extra}</script>`;
  const [a, b, c] = await Promise.all([page('Hi'), page('Hi', 'New menu'), page('Bye')].map((html) => scan.readPage(`${ORIGIN}/x`, 200, html)));
  assert.equal(a.hash, b.hash);
  assert.notEqual(a.hash, c.hash);
  assert.equal(a.description, "It's & more");
  assert.deepEqual(a.evidence.prices, ['₹499']);
});

test('page text is compared the way a reader sees it', () => {
  assert.ok(pageText('<h2>Know who&#x27;s coming</h2><p>Pay <b>₹499</b>.</p>').includes(pageText('who’s coming pay ₹499.')));
  assert.ok(!pageText('<script>secret words</script>').includes('secret'));
});

function connector({ live = true, rpc = async () => ({ ok: true }) } = {}) {
  const calls = [];
  const deps = { rpc: async (name, args) => { calls.push([name, args]); return rpc(name, args); }, quoteIsLive: async () => live, reelVideo: async (id) => (id === 'gone' ? null : `https://files.example/${id}`) };
  const call = async (name, args) => (await handleMarketingMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, deps));
  return { calls, call, deps };
}
const draft = {
  channel: 'linkedin', format: 'text', title: 'RSVP headcount', angle: 'caterer', caption: 'A caption that is long enough.',
  destination_url: `${ORIGIN}/online-rsvp?utm_source=linkedin`, scheduled_at: '2027-01-11T10:00:00+05:30',
  claims: [{ claim: 'Counts adults and children', url: `${ORIGIN}/online-rsvp`, quote: 'Ask for adults and children separately' }],
};

test('the connector offers no way to approve, spend, or change settings', async () => {
  assert.deepEqual(Object.keys(MARKETING_TOOLS).filter((name) => /approve|setting|budget|edit|spend/.test(name)), ['list_approved_posts']);
  const { deps } = connector();
  const list = await handleMarketingMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, deps);
  assert.equal(list.result.tools.length, Object.keys(MARKETING_TOOLS).length);
  assert.ok(list.result.tools.every((tool) => tool.inputSchema.type === 'object'));
});

test('a claim that is not on the live page stops the draft', async () => {
  const { call, calls } = connector({ live: false });
  const reply = await call('submit_post', draft);
  assert.equal(reply.result.isError, true);
  assert.match(reply.result.content[0].text, /Not found on the live page/);
  assert.equal(calls.length, 0);
});

test('drafts are checked before they reach the database', async () => {
  const { call, calls } = connector();
  for (const bad of [{ claims: [] }, { destination_url: 'https://everymoment.in.example.com/' }, { hashtags: ['no-hash'] }, { surprise: 1 }]) {
    assert.equal((await call('submit_post', { ...draft, ...bad })).result.isError, true);
  }
  assert.equal(calls.length, 0);
  assert.equal((await call('submit_post', { ...draft, hashtags: ['#शादी'] })).result.isError, false);
  assert.equal(calls[0][0], 'marketing_submit_post');
});

test('a refusal is explained to Claude; a server fault is not', async () => {
  const id = '0b9c6f1e-2a3d-4e5f-8a7b-1c2d3e4f5a6b';
  const refused = connector({ rpc: async () => { throw new MarketingToolError('This post is not approved.'); } });
  assert.match((await refused.call('claim_post', { post_id: id })).result.content[0].text, /not approved/);
  const broken = connector({ rpc: async () => { throw new Error('db down'); } });
  await assert.rejects(broken.call('claim_post', { post_id: id }), /db down/);
});

test('claiming a template reel hands over a link to upload, or gives the claim back', async () => {
  const run = async (asset) => {
    const calls = [];
    const deps = { quoteIsLive: async () => true, reelVideo: async (id) => (id === 'gone' ? null : `https://files.example/${id}`),
      rpc: async (name) => { calls.push(name); return name === 'marketing_claim_post' ? { caption: 'c', media: [{ type: 'video', asset_id: asset }] } : null; } };
    const reply = await handleMarketingMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'claim_post', arguments: { post_id: '3f2b8c1e-5d4a-4c7b-9e1f-2a6d8b0c4e5f' } } }, deps);
    return { calls, isError: reply.result.isError, text: reply.result.content[0].text };
  };
  assert.deepEqual(JSON.parse((await run('template-reel:r1')).text).media, [{ type: 'video', url: 'https://files.example/r1', upload_to_buffer_first: true }]);
  assert.deepEqual(JSON.parse((await run('buffer-asset')).text).media, [{ type: 'video', asset_id: 'buffer-asset' }]);
  const gone = await run('template-reel:gone');
  assert.equal(gone.isError, true);
  assert.deepEqual(gone.calls, ['marketing_claim_post', 'marketing_record_failure']);
});
