/* eslint-disable @typescript-eslint/no-require-imports */
// The render Edge Functions charge before they call Shotstack — run with: node --test tests/video-render-functions.cjs (offline)
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const world = { job: null, user: null, charge: null, calls: [], shotstack: null };
const db = {
  auth: { getUser: async () => ({ data: { user: world.user }, error: null }) },
  rpc: async (name, args) => name === 'claim_draft_slideshow'
    ? (world.calls.push(['claim', args]), { data: world.claimed, error: null })
    : (world.calls.push(['charge', args]), { data: world.charge, error: null }),
  from: (table) => {
    let patch = null;
    const q = {
      select: () => q,
      eq: () => q,
      update: (p) => ((patch = p), q),
      maybeSingle: async () => ({ data: { slideshow_video_jobs: world.job, video_edit_jobs: world.job, admins: { role: 'client' }, admin_event_memberships: { role: 'client' }, events: { status: 'draft' } }[table], error: null }),
      then: (ok) => { if (patch) world.calls.push(['status', patch.status]); return Promise.resolve({ error: null }).then(ok); },
    };
    return q;
  },
};
const dir = path.join(__dirname, '../supabase/functions');
function serve(name) {
  let handler;
  const run = (file) => {
    const mod = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInNewContext(code, {
      module: mod, exports: mod.exports, Response, console: { error() {} },
      require: (id) => (id.startsWith('.') ? run(path.resolve(path.dirname(file), id)) : id.startsWith('npm:') ? { createClient: () => db } : {}),
      Deno: { env: { get: (k) => (k === 'SHOTSTACK_ENV' ? undefined : 'x') }, serve: (h) => (handler = h) },
      fetch: async () => (world.calls.push(['shotstack']), new Response(JSON.stringify(world.shotstack.body), { status: world.shotstack.status })),
    });
    return mod.exports;
  };
  run(path.join(dir, name, 'index.ts'));
  return async (body) => {
    const res = await handler(new Request('https://x.test', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify(body) }));
    return { status: res.status, ...(await res.json()) };
  };
}
const slideshow = serve('generate-slideshow-video');
const editor = serve('render-video-edit');
const slides = Array.from({ length: 12 }, () => ({ url: 'p', captionTitle: null, captionSubtitle: null, aspect: 1 }));
const start = (over) => slideshow({ jobId: 'j', eventId: 'e', slides, secondsPerPhoto: 4, audioUrl: null, showCaptions: false, theme: {}, ...over });
const steps = () => world.calls.map((c) => c[0]);

beforeEach(() => Object.assign(world, {
  job: { status: 'queued', event_id: 'e', admin_id: 'someone-else' }, user: { id: 'host' }, calls: [],
  charge: { status: 'paid', tokens: 1 }, claimed: true, shotstack: { status: 201, body: { response: { id: 'r1' } } },
}));

test('charges the person who pressed the button, for the real length, before Shotstack', async () => {
  assert.equal((await start()).success, true);
  assert.deepEqual(steps(), ['charge', 'shotstack', 'status']);
  const { p_admin, p_seconds, p_kind } = world.calls[0][1];
  assert.deepEqual([p_admin, p_seconds, p_kind], ['host', 37, 'slideshow']);
});

test('no tokens, a second click, or no access: nothing reaches Shotstack', async () => {
  world.charge = { status: 'insufficient', tokens: 2, balance: 1 };
  const refused = await start();
  assert.equal(refused.status, 402);
  assert.match(refused.error, /needs 2 tokens and you have 1/);
  world.charge = { status: 'duplicate', tokens: 1 };
  assert.equal((await start()).status, 409);
  world.user = null;
  assert.equal((await start()).status, 403);
  assert.ok(!steps().includes('shotstack'));
});

test('when Shotstack refuses, the job turns to error, which refunds it, and the host gets plain words', async () => {
  world.shotstack = { status: 402, body: { message: 'Payment Required' } };
  const r = await start();
  assert.deepEqual(world.calls.at(-1), ['status', 'error']);
  assert.match(r.error, /Nothing was used/);
});

test('a draft without an account is not charged, but is limited', async () => {
  world.user = null;
  world.job.admin_id = null;
  assert.equal((await start()).success, true);
  assert.deepEqual(steps(), ['claim', 'shotstack', 'status']);
  world.calls = [];
  world.claimed = false;
  assert.equal((await start()).status, 429);
  assert.deepEqual(steps(), ['claim']);
});

test('the Video Editor charges for the saved edit', async () => {
  world.job = { status: 'draft', event_id: 'e', edit_json: { timeline: { tracks: [{ clips: [{ start: 0, length: 40 }] }] } } };
  assert.equal((await editor({ jobId: 'j', eventId: 'e' })).success, true);
  assert.equal(world.calls[0][1].p_seconds, 40);
  world.calls = [];
  world.charge = { status: 'unknown_length', tokens: 0 };
  assert.equal((await editor({ jobId: 'j', eventId: 'e' })).status, 400);
  assert.deepEqual(steps(), ['charge']);
});
