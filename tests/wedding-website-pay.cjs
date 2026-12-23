// The website maker's Pay / Save draft (features/sacred-garden/guided-*): one private draft per browser, saved, owned,
// refused once paid. The database, storage and sign-in are fakes; nothing is sent anywhere.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
let db, jar, user, removed;
beforeEach(() => { db = { events: [], wedding_publication_orders: [] }; jar = new Map(); user = null; removed = []; });

function query(table) {
  const filters = []; let action = 'select', payload;
  const run = () => {
    if (action === 'insert') { db[table].push({ ...payload }); return [payload]; }
    const rows = db[table].filter((row) => filters.every((f) => f(row)));
    if (action === 'update') rows.forEach((row) => Object.assign(row, payload));
    return rows.map((row) => ({ ...row }));
  };
  const q = {
    select: () => q, limit: () => q, order: () => q,
    insert: (value) => { action = 'insert'; payload = value; return q; }, update: (value) => { action = 'update'; payload = value; return q; },
    eq: (key, value) => { filters.push((row) => row[key] === value); return q; }, is: (key, value) => { filters.push((row) => (row[key] ?? null) === value); return q; },
    in: (key, values) => { filters.push((row) => values.includes(row[key])); return q; },
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }), then: (ok, fail) => Promise.resolve({ data: run(), error: null }).then(ok, fail),
  };
  return q;
}
const bucket = (name) => ({ list: async () => ({ data: [] }), remove: async (paths) => { removed.push(...paths.map((p) => `${name}/${p}`)); return {}; } });
const map = (row) => row && { id: row.id, slug: row.slug, templateSlug: row.template_slug, honoreeName: row.honoree_name, eventTitle: row.event_title, startAt: row.start_at, endAt: row.end_at, timezone: row.timezone, designConfig: row.design_config ?? null };
const columns = { honoreeName: 'honoree_name', eventTitle: 'event_title', startAt: 'start_at', endAt: 'end_at', designConfig: 'design_config', slug: 'slug', venueName: 'venue_name' };
const mocks = {
  'server-only': {}, 'next/cache': { revalidatePath() {} },
  'next/headers': { cookies: async () => ({ get: (k) => jar.has(k) ? { value: jar.get(k) } : undefined, set: (k, v) => jar.set(k, v) }) },
  '@/lib/supabase/admin': { supabaseAdmin: () => ({ from: query, storage: { from: bucket } }) },
  '@/features/client-access/server': { getClientUser: async () => user },
  '@/services/events': {
    mapEvent: map, getEventById: async (id) => map(db.events.find((row) => row.id === id)) ?? null,
    updateEvent: async (id, input) => { const row = db.events.find((r) => r.id === id); for (const [k, v] of Object.entries(input)) if (columns[k]) row[columns[k]] = v; },
  },
  '@/services/event-edit-window': { getEditWindowSettings: async () => ({}), editWindowState: () => ({ open: true, until: null }) },
  '@/services/wedding-publication-orders': { weddingIdPattern: /^[\da-f-]{36}$/ },
  '@/services/wedding-team': { isWeddingTeamMember: async () => false, weddingTeamEventIds: async () => [] },
  '@/services/template-access': { assertTemplateAllowed: async () => {} },
  '@/services/admin-notifications': { notifyOwnersOfWeddingChange: async () => {} },
  '@/services/event-drafts': { DRAFT_HONOREE_PLACEHOLDER: 'New Event' },
  '@/features/weddings/guided-values': { removeReplacedMedia: async (id, before) => { const m = /^media:(.+)$/.exec(before ?? ''); if (m && m[1].includes(`${id}/design/`)) removed.push(m[1]); } },
  '@/services/uploads': { UploadValidationError: class extends Error {}, publicMediaUrl: (b, p) => `/media/${b}/${p}`, createSignedDesignMediaUpload: async ({ eventId }) => ({ bucket: 'gallery', path: `${eventId}/design/a.jpg`, token: 't', contentType: 'image/jpeg' }) },
};
const cache = {};
function load(file) {
  if (cache[file]) return cache[file].exports;
  const module = (cache[file] = { exports: {} });
  if (file.endsWith('.json')) return (module.exports = JSON.parse(fs.readFileSync(file, 'utf8')));
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, allowJs: true } }).outputText;
  new Function('exports', 'module', 'require', code)(module.exports, module, (name) => {
    if (mocks[name]) return mocks[name];
    if (!/^[.@]\//.test(name) && !name.startsWith('../')) return require(name);
    const base = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.join(path.dirname(file), name);
    return load(['', '.ts', '.tsx', '.js', '.jsx', '.mjs'].map((ext) => base + ext).find((p) => fs.existsSync(p) && fs.statSync(p).isFile()));
  });
  return module.exports;
}
const { startGardenDraftAction, saveGardenAction, requestGardenUploadAction } = load(path.join(root, 'features/sacred-garden/guided-actions.ts'));
const { savedGardenForm } = load(path.join(root, 'features/sacred-garden/guided-store.ts'));
const { sampleDefaults } = load(path.join(root, 'features/sacred-garden/lib/invitation-form.js'));
const { guidedDesignSlug } = load(path.join(root, 'features/weddings/preview-catalog.ts'));
const { weddingPublicationPriceFor } = load(path.join(root, 'lib/wedding-publication.ts'));
const form = (changes) => ({ ...sampleDefaults, groom: 'Ravi', bride: 'Asha', slug: 'ravi-asha', ...changes });

test('a visitor gets one private draft, ready for publish_guided_wedding, and finds it again', async () => {
  assert.deepEqual(await startGardenDraftAction(), { success: true, data: null });
  assert.deepEqual(await saveGardenAction(null, form()), { success: true, data: { signedIn: false } });
  await startGardenDraftAction();
  assert.equal(db.events.length, 1);
  const [row] = db.events;
  assert.equal(row.guided_wedding, true);
  assert.equal(row.status, 'draft');
  assert.equal(row.visibility, 'private');
  assert.equal(row.honoree_name, 'Ravi & Asha');
  assert.equal(row.design_config.bride, 'Asha');
  assert.notEqual(row.slug, 'ravi-asha'); // the address is taken only when they publish
  assert.equal((await savedGardenForm()).slug, 'ravi-asha');
  assert.ok(jar.has('em_guided_garden') && !jar.has('em_guided_wedding'));
  assert.equal(weddingPublicationPriceFor(guidedDesignSlug(map(row))).amountPaise, 49_900);
});

test('without a draft, both names or a date, nothing is saved', async () => {
  assert.equal((await saveGardenAction(null, form())).success, false);
  await startGardenDraftAction();
  assert.match((await saveGardenAction(null, form({ bride: ' ' }))).error, /names/);
  assert.match((await saveGardenAction(null, form({ date: '' }))).error, /date/);
  assert.equal(db.events[0].design_config, undefined);
});

test('a signed-in visitor owns the draft; another account cannot touch it', async () => {
  await startGardenDraftAction();
  user = { id: 'u1' };
  await startGardenDraftAction();
  assert.equal(db.events[0].owner_user_id, 'u1');
  assert.deepEqual(await saveGardenAction(db.events[0].id, form()), { success: true, data: { signedIn: true } });
  user = { id: 'u2' };
  for (const id of [null, db.events[0].id]) {
    assert.equal((await saveGardenAction(id, form({ bride: 'Mallory' }))).success, false);
    assert.equal((await requestGardenUploadAction(id, 'image', 'image/jpeg', 10)).success, false);
  }
  assert.equal((await startGardenDraftAction()).success, false);
  assert.equal(db.events[0].honoree_name, 'Ravi & Asha');
});

test('a paid website is not changed from the public page, only from the account', async () => {
  user = { id: 'u1' };
  await startGardenDraftAction();
  await saveGardenAction(null, form());
  const { id } = db.events[0];
  db.wedding_publication_orders.push({ id: 'o', event_id: id, guided_review: true, kind: 'publish', status: 'paid' });
  assert.match((await startGardenDraftAction()).error, /already paid/);
  assert.match((await saveGardenAction(null, form({ bride: 'Nia' }))).error, /already paid/);
  assert.equal((await saveGardenAction(id, form({ bride: 'Nia' }))).success, true);
});

test('a wedding-editor invitation is refused, and a replaced photo is deleted unless still used', async () => {
  user = { id: 'u1' };
  const other = '11111111-1111-4111-8111-111111111111';
  db.events.push({ id: other, guided_wedding: true, status: 'draft', owner_user_id: 'u1', template_slug: 'punjabi-wedding' });
  assert.equal((await saveGardenAction(other, form())).success, false);
  await startGardenDraftAction();
  const { id } = db.events[1], ref = `media:gallery/${id}/design/a.jpg`;
  await saveGardenAction(id, form({ couplePhoto: ref, venueImage: ref }));
  await saveGardenAction(id, form({ couplePhoto: '', venueImage: ref }));
  assert.deepEqual(removed, []);
  await saveGardenAction(id, form({ couplePhoto: '', venueImage: '' }));
  assert.deepEqual(removed, [`gallery/${id}/design/a.jpg`]);
  assert.equal((await saveGardenAction(id, form({ couplePhoto: 'media:gallery/other/design/a.jpg' }))).success, false);
});
