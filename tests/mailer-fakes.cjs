/* eslint-disable @typescript-eslint/no-require-imports */
// Shared by the live Event Mailer tests: loads the real services against an in-memory Firestore and a fake Resend.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const cache = new Map();
const stubs = new Map();

function load(rel) {
  if (stubs.has(rel)) return stubs.get(rel);
  let file = null;
  for (const c of [rel, `${rel}.ts`, `${rel}.tsx`]) {
    const f = path.join(root, c);
    if (fs.existsSync(f) && fs.statSync(f).isFile()) file = f;
  }
  if (!file) throw new Error(`Cannot resolve ${rel}`);
  if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (cache.has(file)) return cache.get(file).exports;
  const m = new Module(file);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  cache.set(file, m);
  const req = m.require.bind(m);
  m.require = (name) => {
    if (name === 'server-only') return {};
    if (name === 'resend') return { Resend: FakeResend };
    return name.startsWith('@/') ? load(name.slice(2)) : req(name);
  };
  m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX }, fileName: file,
  }).outputText, file);
  return m.exports;
}

// --- fake Resend ------------------------------------------------------------
const mail = { sent: [], keys: new Set(), domains: new Map(), failFor: new Set(), next: 0 };
class FakeResend {
  constructor(key) {
    mail.keys.add(key);
    const one = (p) => {
      if (mail.failFor.has(p.to[0])) return { data: null, error: { name: 'validation_error', message: 'bad', statusCode: 422 } };
      mail.sent.push({ key, ...p });
      return { data: { id: `m${mail.sent.length}` }, error: null };
    };
    this.emails = { send: async (p) => one(p) };
    this.batch = { send: async (ps) => ({ data: { data: ps.map((p) => one(p).data) }, error: null }) };
    this.domains = {
      create: async ({ name }) => {
        if ([...mail.domains.values()].some((d) => d.name === name)) return { data: null, error: { name: 'validation_error', message: 'exists', statusCode: 403 } };
        const d = { id: `d${(mail.next += 1)}`, name, status: 'not_started', records: [{ type: 'TXT', name: 'resend._domainkey', value: 'p=abc', status: 'not_started' }] };
        mail.domains.set(d.id, d);
        return { data: structuredClone(d), error: null };
      },
      get: async (id) => ({ data: structuredClone(mail.domains.get(id)), error: null }),
      verify: async () => ({ data: {}, error: null }),
      remove: async (id) => (mail.domains.delete(id), { data: {}, error: null }),
      list: async () => ({ data: { data: [...mail.domains.values()] }, error: null }),
    };
  }
}

// --- fake Firestore (transactions run one at a time, writes land at the end) --
const docs = new Map();
let lock = Promise.resolve();
const get = (data, f) => f.split('.').reduce((o, k) => o?.[k], data);
const snapOf = (ref) => {
  const data = docs.has(ref.path) ? structuredClone(docs.get(ref.path)) : undefined;
  return { id: ref.id, ref, exists: data !== undefined, data: () => data, get: (f) => get(data, f) };
};
const write = { set: (r, v, o) => docs.set(r.path, { ...(o?.merge ? docs.get(r.path) : null), ...structuredClone(v) }), update: (r, v) => { if (!docs.has(r.path)) throw new Error('missing'); docs.set(r.path, { ...docs.get(r.path), ...structuredClone(v) }); }, delete: (r) => docs.delete(r.path) };
function collection(p, filters = []) {
  const list = () => [...docs.keys()].filter((k) => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/')).map((k) => snapOf(doc(k)))
    .filter((s) => filters.every(([f, op, v]) => (op === '==' ? s.get(f) === v : op === 'array-contains' ? (s.get(f) ?? []).includes(v) : op === '<' ? s.get(f) < v : s.get(f) >= v)));
  return {
    doc: (id) => doc(`${p}/${id}`),
    where: (f, op, v) => collection(p, [...filters, [f, op, v]]),
    listDocuments: async () => [...new Set([...docs.keys()].filter((k) => k.startsWith(`${p}/`)).map((k) => k.slice(p.length + 1).split('/')[0]))].map((id) => doc(`${p}/${id}`)),
    select() { return this; },
    orderBy: (f, dir) => ({ limit: (n) => ({ get: async () => ({ docs: list().filter((s) => s.get(f) !== undefined).sort((a, b) => (a.get(f) < b.get(f) ? -1 : 1) * (dir === 'desc' ? -1 : 1)).slice(0, n) }) }) }),
    limit: (n) => ({ get: async () => ({ docs: list().slice(0, n) }) }),
    get: async () => ({ docs: list(), size: list().length }),
    count: () => ({ get: async () => ({ data: () => ({ count: list().length }) }) }),
    add: async (v) => write.set(doc(`${p}/auto${docs.size}-${Math.random()}`), v),
  };
}
function doc(p) {
  const ref = { path: p, id: p.split('/').pop(), collection: (c) => collection(`${p}/${c}`) };
  ref.get = async () => snapOf(ref);
  ref.set = async (v) => write.set(ref, v);
  ref.create = async (v) => { if (docs.has(p)) throw new Error('exists'); write.set(ref, v); };
  ref.update = async (v) => write.update(ref, v);
  ref.delete = async () => write.delete(ref);
  return ref;
}
function writer(ops) {
  return Object.fromEntries(['set', 'update', 'delete'].map((k) => [k, (r, v, o) => void ops.push([k, r, v, o])]));
}
const db = {
  recursiveDelete: async (ref) => { for (const k of [...docs.keys()]) if (k === ref.path || k.startsWith(`${ref.path}/`)) docs.delete(k); },
  collection: (p) => collection(p),
  getAll: async (...refs) => refs.filter((r) => r.path).map(snapOf),
  batch: () => { const ops = []; return { ...writer(ops), commit: async () => ops.forEach(([k, r, v, o]) => write[k](r, v, o)) }; },
  runTransaction(fn) {
    const run = lock.then(async () => {
      const ops = [];
      const read = (fnRead) => async (...a) => { if (ops.length) throw new Error('Firestore transactions require all reads to be executed before all writes.'); return fnRead(...a); };
      const result = await fn({ ...writer(ops), get: read(async (r) => snapOf(r)), getAll: read(async (...rs) => rs.map(snapOf)) });
      ops.forEach(([k, r, v, o]) => write[k](r, v, o));
      return result;
    });
    lock = run.catch(() => {});
    return run;
  },
};
stubs.set('services/mailer-firestore', { mailerFirestore: () => db, mailerTenantDoc: (id) => doc(`mailerTenants/${id}`), isSafeFirestoreId: (id) => /^[\w-]+$/.test(id), MailerFirestoreSetupError: class extends Error {} });
stubs.set('services/company-holidays', { companyHolidayDays: async () => [] });
stubs.set('services/mailer/brand-logo', { ownLogoPath: () => null, removeMailerLogo: async () => {} });

Object.assign(process.env, { MAILER_EMAIL_CONFIG_STORE: 'firestore', MAILER_SHARED_RESEND_API_KEY: 're_shared_key_123', MAILER_CREDENTIAL_ENCRYPTION_KEY: 'test-key-that-is-at-least-32-characters-long' });
// The gaps between emails are real sleeps; skip them.
const realTimeout = global.setTimeout;
global.setTimeout = (fn, ms, ...a) => realTimeout(fn, ms >= 100 ? 0 : ms, ...a);


function reset() {
  docs.clear();
  Object.assign(mail, { sent: [], keys: new Set(), domains: new Map(), failFor: new Set() });
  delete process.env.MAILER_PLAN_LIMITS;
}

module.exports = { load, stubs, cache, mail, docs, db, reset };
