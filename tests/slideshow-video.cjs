/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exports_ = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('supabase/functions/generate-slideshow-video/edit.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: exports_ });
// round-trip: objects made inside the vm have different prototypes
const build = (over) => JSON.parse(JSON.stringify(exports_.buildSlideshowEdit({
  slides: [slide()], secondsPerPhoto: 3, audioUrl: null, showCaptions: true,
  theme: { primaryColor: '#c9a227', secondaryColor: '#111827', fontFamily: 'Playfair Display' }, ...over,
})));
const slide = (over = {}) => ({ url: 'p', captionTitle: null, captionSubtitle: null, aspect: 1.5, ...over });

test('no format means the original landscape video', () => {
  const e = build({ slides: [slide(), slide()] });
  assert.deepEqual(e.output.size, { width: 1280, height: 720 });
  assert.equal(e.timeline.tracks.length, 1);
  assert.deepEqual(e.timeline.tracks[0].clips.map((c) => [c.start, c.length, c.effect, c.fit]), [[0, 3, 'zoomIn', undefined], [2, 3, 'slideLeft', undefined]]);
});

test('vertical is 1080x1920; upright photos fill it, wide or unmeasured ones sit whole on a blurred copy', () => {
  const e = build({ format: 'vertical', slides: [slide({ aspect: 0.75 }), slide({ url: 'wide' }), slide({ url: 'unknown', aspect: null })] });
  assert.deepEqual(e.output.size, { width: 1080, height: 1920 });
  const [photos, backdrop] = e.timeline.tracks;
  assert.deepEqual(photos.clips.map((c) => c.fit), [undefined, 'contain', 'contain']);
  assert.deepEqual(backdrop.clips.map((c) => [c.asset.src, c.filter, c.start]), [['wide', 'blur', 2], ['unknown', 'blur', 4]]);
});

test('captions are escaped, on the top track, and clear of the app buttons in vertical', () => {
  const slides = [slide({ captionTitle: 'Roka <3', captionSubtitle: "Mum's home" })];
  const caption = (format) => build({ format, slides }).timeline.tracks[0].clips[0];
  assert.ok(caption('vertical').asset.html.includes('Roka &lt;3'));
  assert.ok(caption('vertical').asset.html.includes('Mum&#39;s home'));
  assert.equal(caption('vertical').asset.width, 1080);
  assert.ok(caption('vertical').offset.y >= 0.2);
  assert.equal(caption('landscape').offset.y, 0.04);
});

test('seconds per photo are capped, and music is only added when given', () => {
  assert.equal(build({ secondsPerPhoto: 600 }).timeline.tracks[0].clips[0].length, 6);
  assert.equal(build({}).timeline.soundtrack, undefined);
  assert.equal(build({ audioUrl: 'song' }).timeline.soundtrack.src, 'song');
});
