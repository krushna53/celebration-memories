/* eslint-disable @typescript-eslint/no-require-imports */
// Making a guest's reel again — run with: node --test tests/guest-reel-remake.cjs (offline: the database is a fake)
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { load, stubs } = require('./mailer-fakes.cjs');

const EVENT = '10000000-0000-4000-8000-000000000001';
const state = {};
const tables = () => ({
  invitees: [{ id: 'g', name: 'Priya Shah', event_id: EVENT, reel_consent_at: 'now' }],
  events: [{ id: EVENT, reel_music: null }],
  guest_reels: [state.reel],
  reel_photo_scans: [{ id: 's', event_id: EVENT, storage_path: 'p.jpg', width: 100, height: 100 }],
  reel_photo_faces: [{ scan_id: 's', event_id: EVENT, invitee_id: 'g', is_honoree: false, distance: 0.1, x: 0, y: 0, w: 1, h: 1, box: { x: 0, y: 0, w: 1, h: 1 } }],
});
function from(name) {
  const filters = [];
  let patch = null;
  const run = () => {
    const rows = (tables()[name] ?? []).filter((r) => filters.every((f) => f(r)));
    if (patch) rows.forEach((r) => Object.assign(r, patch));
    if (patch) state.updates += rows.length;
    return rows.map((r) => ({ ...r }));
  };
  const q = new Proxy({}, {
    get: (_, k) => {
      if (k === 'eq') return (c, v) => (filters.push((r) => !(c in r) || r[c] === v), q);
      if (k === 'in') return (c, v) => (filters.push((r) => !(c in r) || v.includes(r[c])), q);
      if (k === 'update') return (p) => ((patch = p), q);
      if (k === 'maybeSingle' || k === 'single') return async () => ({ data: run()[0] ?? null, error: null });
      if (k === 'then') return (ok, no) => Promise.resolve({ data: run(), error: null }).then(ok, no);
      return () => q;
    },
  });
  return q;
}
stubs.set('lib/supabase/admin', { supabaseAdmin: () => ({ from }) });
stubs.set('services/event-access', {
  canViewEvent: async () => true,
  eventPermissions: async () => ({ event: { status: 'active' }, view: true, manage: false, platformAdmin: false }),
});
stubs.set('services/external-media', { externalMediaUrl: async () => 'https://x.test/p.jpg' });
stubs.set('services/storage-quota', { assertEventStorageAvailable: async () => {}, StorageQuotaError: class extends Error {} });
stubs.set('services/uploads', { UploadValidationError: class extends Error {} });
stubs.set('services/life-story', { isBiographyBookMedia: async () => false, isSharedLifeStoryMedia: async () => false });
const headers = require.resolve('next/headers');
require.cache[headers] = { id: headers, filename: headers, loaded: true, exports: { cookies: async () => ({ get: () => undefined }) } };
const reels = load('services/guest-reels');
const event = { id: EVENT, honoreeName: 'Mahesh', hostedBy: 'Jagruti', occasion: 'Birthday', eventTitle: 'Party', category: 'birthday', startAt: '2026-08-23T05:30:00Z', timezone: 'Asia/Kolkata', templateSlug: 'royal-gold' };
beforeEach(() => { state.updates = 0; state.reel = { id: 'r', invitee_id: 'g', event_id: EVENT, status: 'done', render_count: 1, result_path: `${EVENT}/reels/r.mp4`, shotstack_render_id: 'x' }; });

test("a reel that's on its way isn't started, or charged, again", async () => {
  for (const status of ['queued', 'rendering']) {
    state.reel.status = status;
    const again = await reels.queueGuestReel(event, 'g', 'host');
    assert.deepEqual([again.ok, again.reason], [false, 'already being made']);
    assert.deepEqual([state.updates, state.reel.render_count, state.reel.shotstack_render_id], [0, 1, 'x']);
  }
});

test('a finished reel can be made again, under a new charge', async () => {
  const again = await reels.queueGuestReel(event, 'g', 'host');
  assert.deepEqual([again.ok, again.chargeRef, state.reel.status], [true, 'r:2', 'queued']);
});

test('the finished reel keeps playing while a new one renders or fails', async () => {
  const { authorizeMedia } = load('services/media-access');
  for (const status of ['queued', 'rendering', 'error']) {
    state.reel.status = status;
    assert.ok(await authorizeMedia('videos', state.reel.result_path), status);
  }
  assert.equal(await authorizeMedia('videos', `${EVENT}/reels/other.mp4`), null);
});
