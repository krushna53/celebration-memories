// What a shared wedding link shows, and how a regional invite behaves once it is open.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const cache = {};
function load(file) {
  if (cache[file]) return cache[file].exports;
  const module = (cache[file] = { exports: {} });
  if (file.endsWith('.json')) return (module.exports = JSON.parse(fs.readFileSync(file, 'utf8')));
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, allowJs: true } }).outputText;
  new Function('exports', 'module', 'require', code)(module.exports, module, (name) => {
    if (!/^[.@]\//.test(name) && !name.startsWith('../')) return require(name);
    const base = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.join(path.dirname(file), name);
    return load(['', '.ts', '.tsx', '.js', '.jsx', '.mjs'].map((ext) => base + ext).find((p) => fs.existsSync(p) && fs.statSync(p).isFile()));
  });
  return module.exports;
}
const at = (file) => load(path.join(root, file));
const { weddingDesignShareImage, weddingEventShareImage, weddingShareTags } = at('features/weddings/share-image.ts');
const { weddingPreviewCatalog, weddingWebsiteCatalog } = at('features/weddings/preview-catalog.ts');

test('every wedding design has a share picture chat apps accept: a 1200×630 JPEG under 300 KB', () => {
  for (const { slug } of [...weddingPreviewCatalog, ...weddingWebsiteCatalog]) {
    const url = weddingDesignShareImage(slug), file = path.join(root, 'public', new URL(url).pathname);
    assert.ok(fs.existsSync(file), `public/punjabi-wedding/share/${slug}.jpg is missing`);
    const jpeg = fs.readFileSync(file);
    assert.ok(jpeg.length < 300_000, `${slug}: ${jpeg.length} bytes`);
    let i = 2; while (jpeg[i + 1] < 0xc0 || jpeg[i + 1] > 0xc2) i += 2 + jpeg.readUInt16BE(i + 2);
    assert.deepEqual([jpeg.readUInt16BE(i + 7), jpeg.readUInt16BE(i + 5)], [1200, 630], slug);
  }
  assert.equal(weddingDesignShareImage('no-such-design'), null);
  assert.equal(weddingShareTags('telugu-tradition', 'T', 'D').openGraph.images[0].url, weddingDesignShareImage('telugu-tradition'));
});

test('a couple’s own link shows their design, never the sample couple', () => {
  const picture = (templateSlug, designConfig) => weddingEventShareImage({ templateSlug, designConfig })?.split('/').pop();
  assert.equal(picture('punjabi-wedding', { weddingTheme: 'teluguPelli' }), 'telugu-tradition.jpg');
  assert.equal(picture('punjabi-wedding', { weddingTheme: 'royal' }), 'royal-wax-seal.jpg');
  assert.equal(picture('punjabi-wedding', { weddingTheme: 'phulkari' }), 'punjabi-phulkari-v2.jpg');
  assert.equal(picture('punjabi-wedding', { weddingTheme: 'royalV2' }), 'royal-punjabi-palace-v2.jpg');
  assert.equal(picture('punjabi-wedding', { weddingTheme: 'royalV2', openingStyle: 'curtain-palace-3d' }), 'royal-palace-3d.jpg');
  assert.equal(picture('punjabi-wedding', null), 'royal-wax-seal.jpg');
  assert.equal(picture('sacred-garden', {}), 'sacred-garden.jpg');
  assert.equal(picture('sacred-garden', { showcase: 'royal-elephant' }), 'royal-elephant.jpg');
  assert.equal(picture('royal-gold', {}), undefined);
});

test('a regional invite scrolls by itself unless told not to, and swiping is for phones and tablets', () => {
  const { withPageExtras } = at('lib/regional-invite/page-extras.ts'), template = at('lib/regional-invite/template.ts').default;
  const on = withPageExtras('<p>', true), off = withPageExtras('<p>', false);
  assert.match(on, /MutationObserver/); assert.doesNotMatch(off, /<script/);
  for (const page of [on, off]) assert.match(page, /@media \(min-width:768px\) and \(hover:hover\) and \(pointer:fine\)/);
  new Function(on.match(/<script>([\s\S]*)<\/script>/)[1]); // parses
  // what it reaches for in the template is still there
  for (const part of ["classList.remove('locked')", 'id="tassel"', 'class="swipe"', 'id="festDots"', 'id="storyDots"', '<section id="date"', "scroll.classList.add('done')"]) assert.ok(template.includes(part), part);
});

test('no opening shows another couple’s initials: the K&A film became the envelope with their own', () => {
  const { resolveWeddingOpeningStyle, isWeddingOpeningStyle } = at('features/client-access/wedding-fields.ts');
  assert.equal(resolveWeddingOpeningStyle('ivory-wax', true), 'envelope');
  assert.equal(weddingPreviewCatalog.find(({ slug }) => slug === 'south-indian-heritage').opening, 'envelope');
  for (const { opening } of weddingPreviewCatalog) assert.ok(isWeddingOpeningStyle(opening, true), opening);
});

test('the 3D palace costs ₹999 with any theme, other designs stay ₹499, and the website maker does not offer it', () => {
  const { weddingDesignSlugFor } = at('features/weddings/preview-catalog.ts'), { weddingPublicationPriceFor } = at('lib/wedding-publication.ts');
  const price = (theme, opening) => weddingPublicationPriceFor(weddingDesignSlugFor(theme, opening)).amountPaise;
  for (const theme of ['royalV2', 'cinematic', undefined]) assert.equal(price(theme, 'curtain-palace-3d'), 99_900);
  assert.equal(price('royalV2', 'curtain-gold'), 49_900);
  assert.equal(price('royalV2', 'ribbon'), 49_900); // a mix made in the editor
  const { OPENING_CHOICES } = at('features/sacred-garden/lib/openings.js');
  assert.ok(OPENING_CHOICES.every(([value]) => value !== 'curtain-palace-3d'));
  for (const file of ['openings/curtain-palace-3d.mp4', 'openings/curtain-palace-3d.webp', 'palace-3d/cover.webp', 'palace-3d/inside.webp', 'palace-3d/scene.webp'])
    assert.ok(fs.existsSync(path.join(root, 'public/punjabi-wedding', file)), file);
});
