const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const source = ts.transpileModule(fs.readFileSync('lib/request-origin.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(source, { module: mod, exports: mod.exports, URL, require: () => ({ SITE_URL: 'https://everymoment.in' }) });
const own = (headers) => mod.exports.isOwnOrigin({ headers: new Headers(headers) });

test('a draft can be saved from the live site, a deploy preview and localhost', () => {
  assert.equal(own({ origin: 'https://everymoment.in', host: 'internal.netlify' }), true);
  assert.equal(own({ origin: 'https://deploy-preview-24--x.netlify.app', host: 'deploy-preview-24--x.netlify.app' }), true);
  assert.equal(own({ origin: 'https://deploy-preview-24--x.netlify.app', host: 'internal', 'x-forwarded-host': 'deploy-preview-24--x.netlify.app' }), true);
  assert.equal(own({ origin: 'http://localhost:3000', host: 'localhost:3000' }), true);
});

test('another website, a missing origin and an opaque origin are refused', () => {
  for (const origin of ['https://evil.example', 'https://everymoment.in.evil.example', 'http://everymoment.in', 'null', '']) {
    assert.equal(own({ origin, host: 'everymoment.in.live' }), false, origin);
  }
  assert.equal(own({ host: 'everymoment.in' }), false);
});
