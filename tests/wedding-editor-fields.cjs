// The wedding editor's optional fields (blessing, cover date, map, photos, opening, music): read, saved and cleaned up.
// Storage is a fake; nothing is sent anywhere.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const store = { uploaded: [], removed: [] };
const bucket = { upload: async (p) => (store.uploaded.push(p), { error: null }), remove: async (p) => (store.removed.push(...p), {}) };
const mocks = { 'server-only': {}, '@/lib/supabase/admin': { supabaseAdmin: () => ({ storage: { from: () => bucket } }) } };
const cache = {};
function load(file) {
  if (cache[file]) return cache[file];
  const module = { exports: (cache[file] = {}) };
  if (file.endsWith('.json')) return (cache[file] = JSON.parse(fs.readFileSync(file, 'utf8')));
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function('exports', 'module', 'require', code)(module.exports, module, (name) => {
    if (mocks[name]) return mocks[name];
    if (!/^[.@]\//.test(name) && !name.startsWith('../')) return require(name);
    const base = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.join(path.dirname(file), name);
    return load(['', '.ts', '.tsx'].map((ext) => base + ext).find((p) => fs.existsSync(p) && fs.statSync(p).isFile()));
  });
  return module.exports;
}
const { readWeddingPreview, weddingDesignHas, formatWeddingDate } = load(path.join(root, 'features/wedding-preview/model.ts'));
const { readWeddingDraftForm, weddingEventValues, removeReplacedMedia } = load(path.join(root, 'features/weddings/guided-values.ts'));
const event = (designConfig = {}) => ({ designConfig: { bride: 'Asha', groom: 'Ravi', weddingTheme: 'royal', ...designConfig }, startAt: '2027-02-13T13:00:00.000Z',
  timezone: 'Asia/Kolkata', venueName: 'Hall', venueAddress: 'MG Road, Pune', mapsUrl: 'https://maps.google.com/?q=old', mapsEmbedUrl: null, wishMessage: '', dressCode: '', additionalNotes: '' });
async function form(base, fields, photo) {
  const f = new FormData();
  const { draft } = readWeddingPreview(base, {});
  f.append('draft', JSON.stringify({ fields: { ...draft.fields, ...fields }, schedule: [] }));
  if (photo) f.append(photo, new File([await require('sharp')({ create: { width: 20, height: 20, channels: 3, background: 'red' } }).jpeg().toBuffer()], 'p.jpg', { type: 'image/jpeg' }));
  return f;
}
const save = async (base, fields, photo) => {
  store.uploaded = []; store.removed = [];
  const input = await readWeddingDraftForm(await form(base, fields, photo), base, { fromDemo: false });
  assert.equal(input.error, undefined);
  return weddingEventValues('ev1', input, base.designConfig);
};

test('an untouched invitation keeps its map and gains no new settings that change it', () => {
  const { preview } = readWeddingPreview(event(), {});
  assert.equal(preview.mapsUrl, 'https://maps.google.com/?q=old');
  for (const key of ['blessing', 'coverDate', 'venueMap', 'venuePhoto', 'closingPhoto', 'openingStart', 'afterOpening', 'invitationAudio']) assert.ok(!preview.designConfig[key], key);
});

test('text, map, opening and music choices are saved', async () => {
  const { values } = await save(event(), { blessing: '॥ श्री गणेशाय नमः ॥', coverDate: '23rd–24th Nov', venueMap: 'Taj Pune', openingStart: 'auto', afterOpening: 'off', invitationAudio: 'off' });
  assert.equal(values.design_config.blessing, '॥ श्री गणेशाय नमः ॥');
  assert.equal(values.design_config.coverDate, '23rd–24th Nov');
  assert.match(values.maps_url, /Taj/);
  assert.equal(values.design_config.openingStart, 'auto');
  assert.equal(values.design_config.invitationAudio, 'off');
  const link = 'https://maps.app.goo.gl/abc';
  assert.equal(readWeddingPreview(event(), { venueMap: link }).preview.mapsUrl, link);
  assert.match(readWeddingPreview(event({ venueMap: 'Taj' }), { venueMap: '' }).preview.mapsUrl, /MG/);
});

test('a guest-facing address can only be set by the server: other music and photo paths are refused', async () => {
  const input = await readWeddingDraftForm(await form(event(), { invitationAudio: 'https://evil.example/a.mp3' }), event(), { fromDemo: false });
  assert.ok(input.error);
  const { preview } = readWeddingPreview(event(), { venuePhoto: 'on', venuePhotoPath: 'other/file.webp', venuePhotoLocal: 'https://evil.example/x.png' });
  assert.equal(preview.designConfig.venuePhotoPath, undefined);
  assert.equal(preview.designConfig.venuePhotoLocal, undefined);
});

test('photos are stored, kept, replaced and removed', async () => {
  const first = await save(event(), { venuePhoto: 'on' }, 'venuePhoto');
  const saved = first.values.design_config;
  assert.equal(store.uploaded.length, 1);
  assert.equal(saved.venuePhotoPath, `media:gallery/${store.uploaded[0]}`);
  const kept = await save(event(saved), {});
  assert.equal(kept.values.design_config.venuePhotoPath, saved.venuePhotoPath);
  const replaced = await save(event(saved), {}, 'venuePhoto');
  assert.ok(replaced.replaced.some(([a, b]) => a === saved.venuePhotoPath && b && b !== a));
  const removed = await save(event(saved), { venuePhoto: '' });
  assert.equal(removed.values.design_config.venuePhotoPath, undefined);
  assert.ok(removed.replaced.some(([a, b]) => a === saved.venuePhotoPath && !b));
  const lost = await save(event(), { closingPhoto: 'on' }); // picked, but the file is gone after a reload
  assert.equal(lost.values.design_config.closingPhoto, undefined);
});

test('videos and music: only the server sets the file, "on" keeps it and removing it cleans up', async () => {
  const saved = { closingVideo: 'on', closingVideoPath: 'media:gallery/ev1/design/a.mp4', ownMusic: 'on', ownMusicPath: 'media:audio/ev1/design/b.mp3' };
  const kept = await save(event(saved), { closingLayout: 'bleed', dateFormat: 'slash' });
  assert.equal(kept.values.design_config.closingVideoPath, saved.closingVideoPath);
  assert.equal(kept.values.design_config.closingLayout, 'bleed');
  const gone = await save(event(saved), { ownMusic: '' });
  for (const [before, now] of gone.replaced) await removeReplacedMedia('ev1', before, now);
  assert.deepEqual(store.removed, ['ev1/design/b.mp3']);
  store.removed = [];
  await removeReplacedMedia('ev1', 'media:audio/other/design/b.mp3', undefined);
  assert.deepEqual(store.removed, []);
});

test('date formats use the wedding day in its own timezone', () => {
  const at = '2026-11-22T20:00:00.000Z'; // already the 23rd in India
  assert.equal(formatWeddingDate(at, 'Asia/Kolkata', 'day'), 'Monday, 23 November 2026');
  assert.equal(formatWeddingDate(at, 'Asia/Kolkata', 'long'), '23 November 2026');
  assert.equal(formatWeddingDate(at, 'Asia/Kolkata', 'dots'), '23.11.26');
  assert.equal(formatWeddingDate(at, 'Asia/Kolkata', 'us'), 'November 23, 2026');
  assert.equal(formatWeddingDate(at, 'Asia/Kolkata', ''), undefined);
});

test('fields without a place in a design are hidden for it', () => {
  assert.deepEqual(weddingDesignHas('royal'), { coverDate: true, closingPhoto: true, openingControls: true, music: true });
  assert.equal(weddingDesignHas('teluguPelli').coverDate, false);
  assert.equal(weddingDesignHas('christian').music, false);
});
