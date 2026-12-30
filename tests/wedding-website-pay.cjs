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
const { sampleDefaults, buildInvitation, withField } = load(path.join(root, 'features/sacred-garden/lib/invitation-form.js'));
const { OPENING_CHOICES } = load(path.join(root, 'features/sacred-garden/lib/openings.js'));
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

test('a chosen opening is saved, plays in place of the design\'s own, and gives way to the couple\'s own video', async () => {
  await startGardenDraftAction();
  assert.equal((await saveGardenAction(null, form({ openingFilm: 'curtain-gold' }))).success, true);
  assert.equal((await savedGardenForm()).openingFilm, 'curtain-gold');
  assert.equal((await saveGardenAction(null, form({ openingFilm: 'fireworks' }))).success, false);
  for (const showcase of ['', 'royal-elephant', 'curtain-card']) for (const [value] of OPENING_CHOICES) {
    const c = buildInvitation(form({ showcase, openingFilm: value, introVideo: '/intro.mp4' }));
    assert.equal(c.opening, value);
    assert.equal(c.envelope.ready, !value, `${showcase} ${value}`); // never two openings
  }
  assert.equal(withField(form({ openingFilm: 'curtain-gold' }), 'introVideo', '/intro.mp4').openingFilm, '');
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

const { FORM_GROUPS, sampleFor, formGroupsFor } = load(path.join(root, 'features/sacred-garden/lib/invitation-form.js'));
const { DESIGN_CHOICES, designFromLink, otherDesign } = load(path.join(root, 'features/sacred-garden/lib/website-designs.js'));
const { royalElephantContent, curtainCardContent } = load(path.join(root, 'features/sacred-garden/lib/design-content.js'));
const { weddingWebsiteCatalog } = load(path.join(root, 'features/weddings/preview-catalog.ts'));

test('every website of the gallery can be made, saved and paid for in the maker', async () => {
  assert.deepEqual(DESIGN_CHOICES.map(([value]) => value || 'sacred-garden').sort(), weddingWebsiteCatalog.map(({ slug }) => slug).sort());
  await startGardenDraftAction();
  for (const { slug } of weddingWebsiteCatalog) {
    assert.equal((await saveGardenAction(null, form({ showcase: designFromLink(slug) }))).success, true, slug);
    assert.equal(guidedDesignSlug(map(db.events[0])), slug);
    assert.equal(weddingPublicationPriceFor(slug).amountPaise, 49_900);
  }
  assert.equal(db.events.length, 1);
  assert.equal(designFromLink('no-such-design'), undefined);
  assert.equal(otherDesign('constructor'), null);
  assert.equal((await saveGardenAction(null, form({ showcase: 'no-such-design' }))).success, false);
});

test("a couple's website shows their details only, never the sample's", () => {
  for (const [value, content] of [['royal-elephant', royalElephantContent], ['curtain-card', curtainCardContent]]) {
    const sample = sampleFor(value);
    const empty = Object.fromEntries(formGroupsFor(value).flatMap(({ fields }) => fields).map((field) => [field.key ?? field[0], '']));
    const mine = { ...sample, ...empty, showcase: value, groom: 'Ravi', bride: 'Asha', date: '2027-02-14T18:30', program: 'Sunday, 14th Feb\n6:30pm | Wedding | Moti Mahal\n9pm | Dinner | Terrace' };
    const text = JSON.stringify({ ...content(buildInvitation(mine), mine), w: null }); // w: the design's own words and pictures
    assert.match(text, /Ravi/); assert.match(text, /Asha/); assert.match(text, /Moti Mahal/);
    for (const word of [sample.groom, sample.bride, 'Udaipur', 'Lotus', 'Lakeside', 'Kavita', 'Sangeet']) assert.ok(!text.includes(word), `${value}: ${word}`);
    const events = content(buildInvitation(mine), mine).events;
    assert.deepEqual(events.map((event) => event.day ?? event.date), ['Sunday, 14th Feb', 'Sunday, 14th Feb']); // the day is written once in the form
  }
});

test("a new venue is found on the map, not the sample's; a map search the couple typed stays", () => {
  for (const [showcase] of DESIGN_CHOICES) {
    const moved = withField(sampleFor(showcase), 'venueName', 'Moti Mahal');
    assert.equal(moved.venueMap, '');
    assert.match(decodeURIComponent(buildInvitation(moved).location.mapEmbed), /Moti Mahal/);
    assert.equal(withField(sampleFor(showcase), 'groom', 'Ravi').venueMap, sampleFor(showcase).venueMap);
  }
  assert.equal(withField({ ...sampleFor(''), venueMap: 'Moti Mahal Jaipur' }, 'venueAddress', 'Civil Lines').venueMap, 'Moti Mahal Jaipur');
});

test('every pencil opens fields its design has, and every field and page part has a pencil', () => {
  const { editSpots, spotById, barSpots } = load(path.join(root, 'features/sacred-garden/lib/edit-spots.js'));
  const { partsFor } = load(path.join(root, 'features/sacred-garden/lib/page-parts.js'));
  for (const [showcase] of DESIGN_CHOICES) {
    const name = showcase || 'sacred-garden', spots = editSpots(showcase);
    const known = [...formGroupsFor(showcase).flatMap((group) => group.fields).map(([key]) => key), ...partsFor(showcase).map(({ key }) => key)];
    assert.equal(new Set(spots.map(({ id }) => id)).size, spots.length);
    for (const { id, keys, items, bar } of spots) {
      for (const key of keys) assert.ok(known.includes(key), `${name} ${id}: ${key}`);
      for (const item of items) assert.ok(item.label && item.selector && item.keys.length && spotById(showcase, item.id).label, item.id);
      if (Array.isArray(bar)) for (const key of bar) assert.ok(known.includes(key), key);
    }
    const reached = new Set(spots.flatMap(({ keys }) => keys));
    assert.deepEqual(known.filter((key) => !reached.has(key)), showcase === 'royal-elephant' ? ['dateFormat'] : [], name); // Royal Elephant writes the date its own way
  }
  assert.equal(spotById('royal-elephant', `${spotById('royal-elephant', 'schedule').items.find(({ event }) => event).id}#4`).n, 4);
  assert.ok(barSpots('royal-elephant', { compliments: '' }).some(({ id }) => id === 'compliments') && !barSpots('royal-elephant', { compliments: 'A' }).some(({ id }) => id === 'compliments'));
});

test('words and pictures changed on the page are saved, and the form stays as it was', () => {
  const { cleanDesign } = load(path.join(root, 'features/sacred-garden/lib/design.ts'));
  const { PAGE_PARTS, partValues, changedParts } = load(path.join(root, 'features/sacred-garden/lib/page-parts.js'));
  const parts = Object.values(PAGE_PARTS).flat(), form = sampleFor('royal-elephant');
  for (const { key } of parts) assert.ok(!FORM_GROUPS.some((group) => group.fields.some(([name]) => name === key)), key);
  // nothing changed: nothing extra is saved, and the design's own words and pictures show
  const plain = cleanDesign(form, 'ev1');
  assert.ok(parts.every(({ key }) => !(key in plain)));
  assert.equal(partValues('royal-elephant', plain).reTap, 'Tap to open');
  // changed, blanked, put back, and a button left empty
  const saved = cleanDesign({ ...form, reLead: 'Aapka swagat hai', reSwipe: '', reWith: 'with', reTap: ' ', reGarden: 'media:gallery/ev1/design/a.webp', reCorner: '' }, 'ev1');
  const { reLead, reSwipe, reGarden } = saved;
  assert.deepEqual([reLead, reSwipe, reGarden], ['Aapka swagat hai', '', 'media:gallery/ev1/design/a.webp']);
  assert.ok(!('reWith' in saved) && !('reCorner' in saved));
  const shown = partValues('royal-elephant', saved);
  assert.deepEqual([shown.reLead, shown.reSwipe, shown.reTap, shown.reWith], ['Aapka swagat hai', '', 'Tap to open', 'with']);
  assert.deepEqual(changedParts('curtain-card', { ccJoinUs: 'Aaiye' }, 't'), { joinUs: 'Aaiye' });
  assert.throws(() => cleanDesign({ ...form, reGarden: 'media:gallery/ev2/design/a.webp' }, 'ev1'), /another event/);
  assert.throws(() => cleanDesign({ ...form, reGarden: 'javascript:alert(1)' }, 'ev1'), /https link/);
  // Sacred Garden's own words are the ones in this list
  const c = buildInvitation(sampleFor('')), own = load(path.join(root, 'features/sacred-garden/lib/sacred-garden.js')).sacredGarden;
  assert.deepEqual([c.hero.weddingDay, c.hero.scrollLabel, c.hero.video, c.countdown.title, c.countdown.labels, c.schedule.title, c.location.title, c.gifts.title, c.closing.title, c.envelope.tapLabel],
    [own.hero.weddingDay, own.hero.scrollLabel, own.hero.video, own.countdown.title, own.countdown.labels, own.schedule.title, own.location.title, own.gifts.title, own.closing.title, own.envelope.tapLabel]);
});

test('one event edited on the page changes only its own line of the schedule', () => {
  const { programRows, programText } = load(path.join(root, 'features/sacred-garden/lib/invitation-form.js'));
  for (const [showcase] of DESIGN_CHOICES) { const { program } = sampleFor(showcase); assert.equal(programText(programRows(program)), program); }
  const rows = programRows(sampleFor('royal-elephant').program);
  assert.deepEqual(rows[2], { day: 'Sunday, 10th Oct', time: '4pm onwards', title: 'Haldi', location: 'The Lotus Lawns', note: '' });
  const next = programText(rows.map((row, i) => (i === 2 ? { ...row, day: 'Monday, 11th Oct', title: 'Haldi | Holi', location: '', note: 'Wear yellow' } : row)));
  assert.deepEqual(programRows(next)[2], { day: 'Monday, 11th Oct', time: '4pm onwards', title: 'Haldi   Holi', location: '', note: 'Wear yellow' });
  assert.deepEqual(programRows(next).filter((_, i) => i !== 2), rows.filter((_, i) => i !== 2));
});
