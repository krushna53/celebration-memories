const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks) {
  const module = { exports: {} };
  const src = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(src, {
    module, exports: module.exports, URL, URLSearchParams, AbortSignal, Response, Headers, Buffer, console: { log() {}, error() {} }, process, setTimeout,
    require: (name) => (name === 'server-only' ? {} : mocks[name] ?? (() => { throw new Error(`unexpected require ${name}`); })()),
  });
  return module.exports;
}

const share = load('services/social-share.ts', { '@/lib/constants': { SITE_URL: 'https://everymoment.in' } });
const mcp = load('services/social-share-mcp.ts', { '@/services/social-share': share });

const PAGE = `<html><head><title>Fallback</title>
<meta property="og:title" content="Karan &amp; Ananya — Wedding">
<meta property="og:description" content="Join us in Udaipur">
<meta property="og:image" content="/og/karan.jpg"></head></html>`;

let calls;
function mockFetch(handler) {
  calls = [];
  share.deps.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  share.deps.sleep = async () => {};
}
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });

beforeEach(() => {
  for (const k of ['FACEBOOK_PAGE_ID', 'FACEBOOK_PAGE_ACCESS_TOKEN', 'INSTAGRAM_ACCOUNT_ID', 'INSTAGRAM_ACCESS_TOKEN', 'LINKEDIN_ACCESS_TOKEN', 'LINKEDIN_PERSON_ID', 'LINKEDIN_ORGANIZATION_ID', 'MICROLINK_API_KEY', 'SOCIAL_SHARE_ALLOWED_HOSTS']) delete process.env[k];
});

function configureAll() {
  Object.assign(process.env, { FACEBOOK_PAGE_ID: 'page1', FACEBOOK_PAGE_ACCESS_TOKEN: 'fbtok', INSTAGRAM_ACCOUNT_ID: 'ig1', LINKEDIN_ACCESS_TOKEN: 'litok', LINKEDIN_PERSON_ID: 'abc123' });
}

const SHOT = 'https://iad.microlink.io/shot123.jpeg';
function standardHandler(url, init) {
  if (url === 'https://everymoment.in/wedding/webpages/karan-ananya') return new Response(PAGE);
  if (url.startsWith('https://api.microlink.io/?')) return json({ status: 'success', data: { screenshot: { url: SHOT, width: 1280, height: 5200, size: 900000 } } });
  if (url === SHOT) return new Response(new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]));
  if (url === 'https://api.linkedin.com/rest/images?action=initializeUpload') return json({ value: { uploadUrl: 'https://www.linkedin.com/dms-uploads/abc', image: 'urn:li:image:IMG1' } });
  if (url === 'https://www.linkedin.com/dms-uploads/abc') return new Response(null, { status: 201 });
  if (url === 'https://api.linkedin.com/v2/userinfo') return json({ sub: 'fromtoken' });
  if (url.endsWith('/page1/photos')) return json({ id: 'photo5', post_id: 'page1_77' });
  if (url.endsWith('/page1/feed')) return json({ id: 'page1_99' });
  if (url.endsWith('/ig1/media')) return json({ id: 'container7' });
  if (url.includes('/container7?')) return json({ status_code: 'FINISHED' });
  if (url.endsWith('/ig1/media_publish')) return json({ id: 'media8' });
  if (url.includes('/media8?')) return json({ permalink: 'https://www.instagram.com/p/XYZ/' });
  if (url === 'https://api.linkedin.com/rest/posts') return new Response(null, { status: 201, headers: { 'x-restli-id': 'urn:li:share:555' } });
  throw new Error(`unexpected fetch ${url}`);
}

test('only https pages on the site itself can be shared', () => {
  assert.equal(share.checkShareUrl('https://everymoment.in/wedding/stories').ok, true);
  assert.equal(share.checkShareUrl('https://www.everymoment.in/x').ok, true);
  assert.equal(share.checkShareUrl('http://everymoment.in/x').ok, false);
  assert.equal(share.checkShareUrl('https://evil.example/everymoment.in').ok, false);
  assert.equal(share.checkShareUrl('https://everymoment.in.evil.example/').ok, false);
  assert.equal(share.checkShareUrl('not a url').ok, false);
  process.env.SOCIAL_SHARE_ALLOWED_HOSTS = 'deploy-preview-6--everymoment.netlify.app';
  assert.equal(share.checkShareUrl('https://deploy-preview-6--everymoment.netlify.app/a').ok, true);
  assert.equal(share.checkShareUrl('https://everymoment.in/a').ok, false);
});

test('preview reads og tags and resolves a relative image', async () => {
  mockFetch(standardHandler);
  const p = await share.readPagePreview('https://everymoment.in/wedding/webpages/karan-ananya');
  assert.equal(p.title, 'Karan & Ananya — Wedding');
  assert.equal(p.description, 'Join us in Udaipur');
  assert.equal(p.image, 'https://everymoment.in/og/karan.jpg');
});

test('link style: posts link cards to all three platforms with the right API calls', async () => {
  configureAll();
  mockFetch(standardHandler);
  const results = await share.sharePage({ url: 'https://everymoment.in/wedding/webpages/karan-ananya', caption: 'New sample (Udaipur) #wedding', platforms: ['facebook', 'instagram', 'linkedin'], style: 'link' });
  assert.equal(JSON.stringify(results.map((r) => [r.platform, r.ok, r.url])), JSON.stringify([
    ['facebook', true, 'https://www.facebook.com/page1_99'],
    ['instagram', true, 'https://www.instagram.com/p/XYZ/'],
    ['linkedin', true, 'https://www.linkedin.com/feed/update/urn:li:share:555'],
  ]));

  const fb = new URLSearchParams(calls.find((c) => c.url.endsWith('/page1/feed')).init.body);
  assert.equal(fb.get('link'), 'https://everymoment.in/wedding/webpages/karan-ananya');
  assert.equal(fb.get('access_token'), 'fbtok');

  const ig = new URLSearchParams(calls.find((c) => c.url.endsWith('/ig1/media')).init.body);
  assert.equal(ig.get('image_url'), 'https://everymoment.in/og/karan.jpg');
  assert.match(ig.get('caption'), /karan-ananya$/);

  const li = calls.find((c) => c.url === 'https://api.linkedin.com/rest/posts');
  const liBody = JSON.parse(li.init.body);
  assert.equal(liBody.author, 'urn:li:person:abc123');
  assert.equal(liBody.commentary, 'New sample \\(Udaipur\\) \\#wedding');
  assert.equal(liBody.content.article.title, 'Karan & Ananya — Wedding');
  assert.equal(li.init.headers['x-restli-protocol-version'], '2.0.0');
});

test('screenshot style (default): first-screen screenshot uploaded to LinkedIn, link added to the text', async () => {
  configureAll();
  mockFetch(standardHandler);
  const results = await share.sharePage({ url: 'https://everymoment.in/wedding/webpages/karan-ananya', caption: 'Our newest sample site', platforms: ['linkedin', 'facebook', 'instagram'] });
  assert.equal(JSON.stringify(results.map((r) => [r.platform, r.ok])), JSON.stringify([['linkedin', true], ['facebook', true], ['instagram', true]]));

  const shotCall = calls.find((c) => c.url.startsWith('https://api.microlink.io/?'));
  const q = new URL(shotCall.url).searchParams;
  assert.equal(q.get('url'), 'https://everymoment.in/wedding/webpages/karan-ananya');
  assert.equal(q.get('screenshot.fullPage'), null, 'first screen only, not the whole page');
  assert.equal(q.get('viewport.width'), '1200');
  assert.equal(q.get('viewport.height'), '630');
  assert.equal(q.get('viewport.deviceScaleFactor'), '1.2', '1440px wide: fits Instagram too');
  assert.equal(calls.filter((c) => c.url.startsWith('https://api.microlink.io/')).length, 1, 'one screenshot shared by all platforms');

  const init = JSON.parse(calls.find((c) => c.url.includes('initializeUpload')).init.body);
  assert.equal(init.initializeUploadRequest.owner, 'urn:li:person:abc123');
  const put = calls.find((c) => c.url === 'https://www.linkedin.com/dms-uploads/abc');
  assert.equal(put.init.method, 'PUT');
  assert.equal(put.init.body.byteLength, 6);

  const post = JSON.parse(calls.find((c) => c.url === 'https://api.linkedin.com/rest/posts').init.body);
  assert.equal(post.content.media.id, 'urn:li:image:IMG1');
  assert.equal(post.content.article, undefined);
  assert.match(post.commentary, /^Our newest sample site\n\n👉 https:\/\/everymoment.in\/wedding\/webpages\/karan-ananya$/);

  const fb = new URLSearchParams(calls.find((c) => c.url.endsWith('/page1/photos')).init.body);
  assert.equal(fb.get('url'), SHOT);
  assert.match(fb.get('caption'), /karan-ananya$/);
  // Instagram keeps the og:image (it crops tall screenshots).
  assert.equal(new URLSearchParams(calls.find((c) => c.url.endsWith('/ig1/media')).init.body).get('image_url'), 'https://everymoment.in/og/karan.jpg');
});

test('a screenshot approved in preview is reused, not retaken; a caption with the link is not doubled', async () => {
  configureAll();
  mockFetch(standardHandler);
  const url = 'https://everymoment.in/wedding/webpages/karan-ananya';
  const [r] = await share.sharePage({ url, caption: `Look: ${url}`, platforms: ['linkedin'], screenshotUrl: SHOT });
  assert.equal(r.ok, true);
  assert.equal(calls.some((c) => c.url.startsWith('https://api.microlink.io/')), false);
  const post = JSON.parse(calls.find((c) => c.url === 'https://api.linkedin.com/rest/posts').init.body);
  assert.equal(post.commentary.split('karan-ananya').length, 2);
});

test('LINKEDIN_ORGANIZATION_ID posts as the company page', async () => {
  configureAll();
  delete process.env.LINKEDIN_PERSON_ID;
  process.env.LINKEDIN_ORGANIZATION_ID = 'urn:li:organization:4242';
  mockFetch(standardHandler);
  const [r] = await share.sharePage({ url: 'https://everymoment.in/wedding/webpages/karan-ananya', caption: 'Hi', platforms: ['linkedin'] });
  assert.equal(r.ok, true);
  assert.equal(JSON.parse(calls.find((c) => c.url === 'https://api.linkedin.com/rest/posts').init.body).author, 'urn:li:organization:4242');
  assert.equal(JSON.parse(calls.find((c) => c.url.includes('initializeUpload')).init.body).initializeUploadRequest.owner, 'urn:li:organization:4242');
  assert.equal(calls.some((c) => c.url.includes('userinfo')), false);
  assert.match(await share.describeLinkedIn(), /company page/);
});

test('screenshot failure is reported clearly and nothing is posted to LinkedIn', async () => {
  configureAll();
  mockFetch((url, init) => (url.startsWith('https://api.microlink.io/') ? json({ status: 'fail', message: 'rate limit reached' }, 429) : standardHandler(url, init)));
  const [r] = await share.sharePage({ url: 'https://everymoment.in/wedding/webpages/karan-ananya', caption: 'Hi', platforms: ['linkedin'] });
  assert.equal(r.ok, false);
  assert.match(r.error, /rate limit reached/);
  assert.equal(calls.some((c) => c.url.startsWith('https://api.linkedin.com/rest/')), false);
});

test('one failing platform does not stop the others; unconfigured ones say so', async () => {
  Object.assign(process.env, { FACEBOOK_PAGE_ID: 'page1', FACEBOOK_PAGE_ACCESS_TOKEN: 'fbtok', LINKEDIN_ACCESS_TOKEN: 'litok', LINKEDIN_PERSON_ID: 'abc123' });
  mockFetch((url, init) => (url.endsWith('/page1/feed') ? json({ error: { message: 'Invalid OAuth access token' } }, 400) : standardHandler(url, init)));
  const results = await share.sharePage({ url: 'https://everymoment.in/wedding/webpages/karan-ananya', caption: 'Hi', platforms: ['facebook', 'instagram', 'linkedin'], style: 'link' });
  assert.equal(results[0].ok, false);
  assert.match(results[0].error, /Invalid OAuth access token/);
  assert.equal(results[1].ok, false);
  assert.match(results[1].error, /isn't configured/);
  assert.equal(results[2].ok, true);
});

test('instagram without any image fails clearly and never calls the API', async () => {
  configureAll();
  mockFetch((url, init) => (url.startsWith('https://everymoment.in/') ? new Response('<html><title>x</title></html>') : standardHandler(url, init)));
  const [r] = await share.sharePage({ url: 'https://everymoment.in/plain', caption: 'Hi', platforms: ['instagram'] });
  assert.equal(r.ok, false);
  assert.match(r.error, /needs a public https image/);
  assert.equal(calls.some((c) => c.url.includes('/ig1/')), false);
});

test('a link off the site is refused before anything is posted', async () => {
  configureAll();
  mockFetch(() => { throw new Error('should not fetch'); });
  const results = await share.sharePage({ url: 'https://evil.example/', caption: 'x', platforms: ['facebook', 'linkedin'] });
  assert.equal(results.every((r) => !r.ok), true);
  assert.equal(calls.length, 0);
});

test('MCP handshake, tool list and tool call', async () => {
  const init = await mcp.handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.ok(init.result.capabilities.tools);
  assert.equal(await mcp.handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);

  const list = await mcp.handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(JSON.stringify(list.result.tools.map((t) => t.name)), JSON.stringify(['list_social_accounts', 'preview_page', 'share_page']));

  configureAll();
  mockFetch(standardHandler);
  const call = await mcp.handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'share_page', arguments: { url: 'https://everymoment.in/wedding/webpages/karan-ananya', caption: 'Hello', platforms: ['facebook'], style: 'link' } } });
  assert.equal(call.result.isError, false);
  assert.match(call.result.content[0].text, /facebook: posted — https:\/\/www.facebook.com\/page1_99/);

  const bad = await mcp.handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'share_page', arguments: { url: 'https://everymoment.in/', caption: 'x', platforms: ['tiktok'] } } });
  assert.equal(bad.result.isError, true);

  const preview = await mcp.handleMcpMessage({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'preview_page', arguments: { url: 'https://everymoment.in/wedding/webpages/karan-ananya' } } });
  assert.match(preview.result.content[0].text, /Screenshot of the first screen \(1280×5200\): https:\/\/iad.microlink.io\/shot123.jpeg/);

  process.env.LINKEDIN_PERSON_ID = '';
  const accounts = await mcp.handleMcpMessage({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'list_social_accounts', arguments: {} } });
  assert.match(accounts.result.content[0].text, /linkedin: ready: posts to your personal profile/);

  const unknown = await mcp.handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'resources/list' });
  assert.equal(unknown.error.code, -32601);
});
