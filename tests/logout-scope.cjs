// Logging out must end only this browser's session: Supabase's default ("global") also ends the
// session Claude holds for the Event Mailer connector. Run: node --test tests/logout-scope.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
// Deleting an account signs it out everywhere, on purpose.
const EVERYWHERE = ['features/admin/delete-account/actions.ts'];

function* sources(dir) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) yield* sources(file);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) yield file;
  }
}

test('every log out ends only this browser\'s session', () => {
  let calls = 0;
  for (const file of ['app', 'components', 'features', 'hooks', 'lib', 'services'].flatMap((dir) => [...sources(dir)])) {
    for (const [, args] of fs.readFileSync(path.join(root, file), 'utf8').matchAll(/auth\.signOut\(([^)]*)\)/g)) {
      calls += 1;
      if (EVERYWHERE.includes(file)) continue;
      assert.match(args, /scope: "local"/, `${file}: use auth.signOut({ scope: "local" })`);
    }
  }
  assert.ok(calls >= 8, 'found the log out calls');
});
