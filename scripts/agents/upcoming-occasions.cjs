/* eslint-disable @typescript-eslint/no-require-imports */
// Read-only helper for the birthday-agent (.claude/agents/birthday-agent.md).
// Lists birthdays and work anniversaries coming up in a contacts CSV, using the
// same date rules as the Mailer automations (lib/mailer/automations.ts).
// It never sends email and never writes anything.
//
// Usage:
//   node scripts/agents/upcoming-occasions.cjs [contacts.csv] [--today YYYY-MM-DD] [--days N] [--json]
// Without a CSV it uses the Mailer's built-in sample contacts.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..', '..');
const cache = new Map();

// Loads the app's TypeScript files directly (same loader as tests/*.cjs).
function load(rel) {
  let file = null;
  for (const candidate of [rel, `${rel}.ts`, `${rel}.tsx`]) {
    const f = path.join(root, candidate);
    if (fs.existsSync(f) && fs.statSync(f).isFile()) file = f;
  }
  if (!file) throw new Error(`Cannot resolve ${rel}`);
  if (cache.has(file)) return cache.get(file).exports;
  const m = new Module(file);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  cache.set(file, m);
  const req = m.require.bind(m);
  m.require = (name) => (name === 'server-only' ? {} : name.startsWith('@/') ? load(name.slice(2)) : req(name));
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  m._compile(out, file);
  return m.exports;
}

function parseArgs(argv) {
  const opts = { csv: null, today: null, days: 30, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--today') opts.today = argv[++i];
    else if (a === '--days') opts.days = Number(argv[++i]);
    else if (a === '--json') opts.json = true;
    else if (!a.startsWith('--')) opts.csv = a;
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { upcomingOccasions, todayIn, isValidCalendarDate } = load('lib/mailer/automations');
  const { analyzeContactCsv, SAMPLE_CONTACTS_CSV } = load('lib/mailer/csv-import');

  const today = opts.today ?? todayIn(Date.now());
  if (!isValidCalendarDate(today)) throw new Error(`--today must be a real date as YYYY-MM-DD, got "${today}"`);
  if (!Number.isInteger(opts.days) || opts.days < 0 || opts.days > 366) throw new Error('--days must be a whole number from 0 to 366');

  const csvText = opts.csv ? fs.readFileSync(path.resolve(opts.csv), 'utf8') : SAMPLE_CONTACTS_CSV;
  const analysis = analyzeContactCsv(csvText, [], { eventIds: [] });
  if (analysis.fatalError) throw new Error(analysis.fatalError);

  const now = new Date().toISOString();
  const contacts = analysis.toImport.map((c, i) => ({
    id: `csv-${i + 1}`,
    dateOfBirth: '',
    joiningDate: '',
    department: '',
    createdAt: now,
    updatedAt: now,
    ...c,
  }));
  const subscribed = contacts.filter((c) => c.subscribed !== false);

  const rows = upcomingOccasions(subscribed, today, opts.days).map((o) => ({
    date: o.date,
    kind: o.kind,
    name: `${o.contact.firstName} ${o.contact.lastName}`.trim(),
    email: o.contact.email,
    years: o.kind === 'work_anniversary' ? o.years : null,
  }));

  if (opts.json) {
    console.log(JSON.stringify({ today, days: opts.days, source: opts.csv ?? 'sample', contacts: contacts.length, occasions: rows }, null, 2));
    return;
  }
  console.log(`Upcoming occasions from ${today} (next ${opts.days} days) — ${opts.csv ?? 'built-in sample'}, ${contacts.length} contacts`);
  if (rows.length === 0) {
    console.log('None.');
    return;
  }
  for (const r of rows) {
    const what = r.kind === 'birthday' ? 'Birthday' : `Work anniversary (${r.years} ${r.years === 1 ? 'year' : 'years'})`;
    console.log(`${r.date}  ${what.padEnd(28)} ${r.name} <${r.email}>`);
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
