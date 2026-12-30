// The pencils on the wedding editor's preview: the design's own words and pictures are saved only when the couple change
// them, and everything the form edits has a pencil or a button over the preview. Storage is a fake; nothing is sent anywhere.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const mocks = { 'server-only': {}, '@/lib/supabase/admin': { supabaseAdmin: () => ({ storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({}) }) } }) } };
const cache = {};
function load(file) {
  if (cache[file]) return cache[file];
  if (file.endsWith('.json')) return (cache[file] = JSON.parse(fs.readFileSync(file, 'utf8')));
  const module = { exports: (cache[file] = {}) };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('exports', 'module', 'require', code)(module.exports, module, (name) => {
    if (mocks[name]) return mocks[name];
    if (!/^[.@]\//.test(name) && !name.startsWith('../')) return require(name);
    const base = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.join(path.dirname(file), name);
    return load(['', '.ts', '.tsx'].map((ext) => base + ext).find((p) => fs.existsSync(p) && fs.statSync(p).isFile()));
  });
  return (cache[file] = module.exports);
}
const at = (file) => load(path.join(root, file));
const model = at('features/wedding-preview/model.ts'), { readWeddingPreview } = model;
const parts = at('lib/wedding-parts.ts');
const spots = at('features/wedding-preview/edit-spots.ts');
const { weddingSectionText, weddingFileSlots } = at('features/client-access/wedding-fields.ts');
const { readWeddingDraftForm, weddingEventValues } = at('features/weddings/guided-values.ts');
const { receptionIndex, parseSchedule, RECEPTION_WORDS } = at('lib/wedding-content.ts');
const own = at('lib/regional-invite/own-parts.ts'), { build } = at('lib/regional-invite/build.ts'), { weddingToInviteConfig } = at('lib/regional-invite/from-wedding.ts');

const themes = model.themes.map(([id]) => id), regional = themes.filter((id) => parts.weddingKind(id) === 'regional');
const event = (designConfig = {}) => ({ designConfig: { bride: 'Asha', groom: 'Ravi', weddingTheme: 'royal', ...designConfig }, startAt: '2027-02-13T13:00:00.000Z', timezone: 'Asia/Kolkata',
  venueName: 'Hall', venueAddress: 'MG Road, Pune', mapsUrl: null, mapsEmbedUrl: null, wishMessage: '', dressCode: '', additionalNotes: '' });
async function save(base, fields, schedule) {
  const { draft } = readWeddingPreview(base, {}), f = new FormData();
  f.append('draft', JSON.stringify({ fields: { ...draft.fields, ...fields }, schedule: schedule ?? draft.schedule }));
  const input = await readWeddingDraftForm(f, base, { fromDemo: false });
  assert.equal(input.error, undefined);
  return (await weddingEventValues('ev1', input, base.designConfig)).values.design_config;
}

test('an untouched invitation gains none of the new words and pictures', async () => {
  const known = [...parts.weddingWordKeys, ...parts.weddingPictureSlots].filter((key) => !weddingSectionText.some((entry) => entry.key === key));
  const { preview, draft } = readWeddingPreview(event(), {}), saved = await save(event(), {});
  for (const key of known) for (const where of [preview.designConfig, draft.fields, saved]) assert.ok(!(key in where), key);
});

test('own words are saved, removed words stay removed, and the design’s own come back', async () => {
  const saved = await save(event(), { wDays: 'Din', wHours: '', wCopy: parts.NO_WORDS });
  assert.equal(saved.wDays, 'Din');
  assert.ok(!('wHours' in saved));
  const say = parts.wordsFor('royal', saved);
  assert.deepEqual([say('wDays'), say('wHours'), say('wCopy')], ['Din', 'hours', '']);
  assert.equal(parts.wordsFor('royal', { wSkip: parts.NO_WORDS })('wSkip'), 'Skip intro'); // a button is never empty
  assert.equal(parts.wordsFor('royal', {})('wOpenHint', 'Tap the seal'), 'Tap the seal');
  assert.ok(!('wDays' in await save(event(saved), { wDays: '' })));
});

test('pictures: only the server sets the file; a ceremony names its own', async () => {
  const kept = { sceneArt: 'on', sceneArtPath: 'media:gallery/ev1/design/a.jpg' };
  assert.equal((await save(event(kept), {})).sceneArtPath, kept.sceneArtPath);
  assert.ok(!('sceneArtPath' in await save(event(kept), { sceneArt: '' })));
  assert.ok(!('sceneArt' in await save(event(), { sceneArt: 'on' }))); // picked, but not uploaded yet
  assert.equal(readWeddingPreview(event(), { sceneArt: 'on', sceneArtPath: 'other/x.jpg', sceneArtLocal: 'https://evil.example/x.png' }).preview.designConfig.sceneArtPath, undefined);
  const line = { key: 'a', name: 'Sangeet', time: '', venue: '', details: '' };
  assert.equal(parseSchedule(JSON.stringify([{ ...line, photo: 'ceremonyPhoto2' }]))[0].photo, 'ceremonyPhoto2');
  assert.equal(parseSchedule(JSON.stringify([{ ...line, photo: 'https://evil.example/x.png' }])), undefined);
  assert.equal(parts.ceremonyPhotoSlots.length, 24);
  for (const slot of parts.weddingPictureSlots) assert.equal(weddingFileSlots[slot].kind, 'image');
});

/** What the fields of the panel cover, key by key. */
const covers = { '@names': ['bride', 'groom'], '@artwork': ['coupleCaricature'], '@place': ['venueName', 'venueAddress'] };
test('everything the form edits can be reached with a pencil or a button, in every design', () => {
  const form = [...model.invitationPreviewFields, ...model.eventPreviewFields, ...model.appearanceFields].map(([key]) => key)
    .concat(weddingSectionText.map(({ key }) => key), 'weddingTheme', 'openingStyle', 'sealMonogram', 'coupleCaricature', 'startAt', 'venueMap', 'venuePhoto');
  // headings that a design does not show at all
  const without = {
    palace: ['welcomeKicker'], rajasthani: ['heroImage', 'coupleCaricature'], christian: ['heroImage', 'coupleCaricature'], maharashtrian: ['heroImage', 'coupleCaricature'],
    regional: weddingSectionText.map(({ key }) => key).concat('heroIntro', 'gift', 'closing', 'accommodation', 'travel', 'coupleStory', 'wishMessage', 'dressCode', 'additionalNotes'),
  };
  for (const theme of themes) {
    const kind = parts.weddingKind(theme), has = model.weddingDesignHas(theme);
    const reached = new Set(spots.weddingSpots(theme).flatMap(({ keys }) => keys.flatMap((key) => [key, ...(covers[key] ?? [])])));
    const wanted = [...form, ...(has.coverDate ? ['coverDate', 'dateFormat'] : []), ...(has.closingPhoto ? ['closingPhoto', 'closingVideo', 'closingLayout'] : []),
      ...(has.openingControls ? ['openingVideo', 'openingVideoWide', 'openingStart', 'afterOpening', 'ownMusic'] : []), ...(has.music ? ['invitationAudio'] : []), '@questions', '@schedule'];
    assert.deepEqual(wanted.filter((key) => !reached.has(key) && !(without[kind] ?? []).includes(key)), [], theme);
  }
});

test('every name in the designs’ data-edit marks opens a field', () => {
  const dir = path.join(root, 'templates/PunjabiWedding');
  const marks = [...fs.readdirSync(dir).filter((name) => name.endsWith('.tsx')).map((name) => fs.readFileSync(path.join(dir, name), 'utf8')), fs.readFileSync(path.join(root, 'lib/regional-invite/own-parts.ts'), 'utf8')]
    .flatMap((code) => [...code.matchAll(/data-edit="([^"]+)"|\["[#.][^"]*", "([^"]+)"/g)].flatMap((found) => (found[1] ?? found[2]).split(' ')));
  assert.ok(marks.length > 200);
  const named = (key) => themes.some((theme) => spots.labelOf(theme, key) !== key);
  assert.deepEqual([...new Set(marks)].filter((key) => !key.startsWith('#') && !named(key)), []);
});

test('a ceremony’s picture can only be chosen where the design shows one', () => {
  const files = { shared: 'wedding-timeline', palace: 'palace-v2', phulkariV2: 'phulkari-v2', rajasthani: 'rajasthani-v6', christian: 'christian-v4', maharashtrian: 'maharashtrian-v6' };
  for (const theme of themes.filter((id) => !regional.includes(id))) {
    const code = fs.readFileSync(path.join(root, `templates/PunjabiWedding/${files[parts.weddingKind(theme)]}.tsx`), 'utf8');
    assert.equal(parts.showsCeremonyPhotos(theme), code.includes('photoUrl'), theme);
  }
});

test('pencil ids name a section, a text in it, or one ceremony’s line', () => {
  assert.equal(spots.weddingSpot('royal', 'welcome').whole, true);
  assert.deepEqual(spots.weddingSpot('royal', 'welcome/brideParents wDaughterOf').keys, ['brideParents', 'wDaughterOf']);
  const line = spots.weddingSpot('phulkari', 'ceremonies/@time#2');
  assert.deepEqual([line.section, line.keys, line.ceremony], ['ceremonies', ['@time'], 2]);
  assert.equal(spots.weddingSpot('royal', 'marquee'), undefined);
});

const invite = (theme, words) => {
  const config = weddingToInviteConfig({ theme, startAt: '2027-02-13T05:00:00.000Z', timezone: 'Asia/Kolkata', bride: 'Asha', groom: 'Ravi', honoreeName: 'Asha & Ravi', brideParents: 'Mr & Mrs Rao', groomParents: 'Mr & Mrs Iyer',
    families: 'The Rao and Iyer families', venueName: 'Hall', venueAddress: 'MG Road, Pune', mapsUrl: 'https://maps.google.com/?q=Pune', music: true,
    schedule: [{ key: 'a', name: 'Sangeet', time: 'Friday, 12 February 2027 · 7:00 PM', venue: 'Lawn', details: '', dressCode: 'Pink' }, { key: 'b', name: 'Reception', time: 'Saturday, 13 February 2027 · 7:30 PM', venue: 'Hall', details: '', dressCode: 'Black tie' }],
    words });
  return build(config);
};
test('each of the regional designs’ words is found on the page and can be changed', () => {
  // the ones the invite's own config carries (from-wedding.ts), and those drawn elsewhere
  const elsewhere = ['wSonOf', 'wDaughterOf', 'wMuhurat', 'wBlessing', 'wFamilies', 'wSeal', 'wTagLine', 'wCopy', ...[1, 2, 3, 4, 5, 6].map((n) => `wCaption${n}`)];
  const keys = parts.weddingWords('gujaratiBandhani').map(({ key }) => key).filter((key) => !elsewhere.includes(key));
  assert.ok(regional.length === 10 && keys.length > 25);
  for (const theme of regional) {
    const html = invite(at('lib/wedding-regional-themes.ts').regionalInviteTheme(theme)), plain = own.withOwnWords(html, parts.wordsFor(theme, {}));
    assert.equal(plain, html, `${theme}: nothing changed, nothing touched`);
    const changed = own.withOwnWords(html, parts.wordsFor(theme, Object.fromEntries(keys.map((key) => [key, `<${key}>`]))));
    assert.deepEqual(keys.filter((key) => !changed.includes(`&lt;${key}&gt;`)), [], theme);
  }
  assert.match(invite('gujarati-bandhani', { sonOf: 'Beta of', daughterOf: 'Beti of', muhurat: 'Phere', blessing: 'Jai Ho', families: 'All of us', seal: 'XY' }), /Beta of[\s\S]*Phere[\s\S]*All of us/);
});

test('a ceremony’s photo and the story photos go on a regional invite; the rest of it stays', () => {
  const html = invite('gujarati-bandhani'), say = parts.wordsFor('gujaratiBandhani', {});
  assert.equal(own.withOwnPictures(html, 'gujarati-bandhani', {}, [{}, {}], [undefined], say, true), html);
  const shown = own.withOwnPictures(html, 'gujarati-bandhani', { frame: 'https://x.test/f.webp' }, [{}, { photoUrl: 'https://x.test/two.jpg' }], [undefined, 'https://x.test/story.jpg'], say, false);
  assert.ok(shown.includes('https://x.test/f.webp') && shown.includes('https://x.test/story.jpg'));
  assert.ok(shown.indexOf('https://x.test/two.jpg') > shown.indexOf('<h3>Sangeet</h3>'));
  assert.ok(!shown.includes('ph contain'), 'the sample couple is not shown with their own photos');
});

test('the reception is the same ceremony for the editor and the regional invite', () => {
  const source = fs.readFileSync(path.join(root, 'lib/regional-invite/build.ts'), 'utf8');
  assert.ok(source.includes(JSON.stringify(RECEPTION_WORDS).replace(/,/g, ', ')));
  assert.equal(receptionIndex([{ name: 'Haldi' }, { name: 'Grand Reception' }]), 1);
  assert.equal(receptionIndex([{ name: 'Haldi' }]), -1);
});
