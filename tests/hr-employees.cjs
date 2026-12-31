/* eslint-disable @typescript-eslint/no-require-imports */
// HR Management → Employees (phase 1) — run with: node --test tests/hr-employees.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { randomUUID } = require('node:crypto');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const cache = new Map();
const stubs = new Map();
function load(rel) {
  if (stubs.has(rel)) return stubs.get(rel);
  const file = path.join(root, rel.endsWith('.ts') ? rel : `${rel}.ts`);
  if (cache.has(file)) return cache.get(file).exports;
  const m = new Module(file);
  m.filename = file;
  m.paths = Module._nodeModulePaths(path.dirname(file));
  cache.set(file, m);
  const req = m.require.bind(m);
  m.require = (name) => (name === 'server-only' ? {} : name.startsWith('@/') ? load(name.slice(2)) : req(name));
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  m._compile(out, file);
  return m.exports;
}

// --- a tiny in-memory stand-in for Firestore (paths, queries, transactions, batches) ---
class FakeSetupError extends Error {}
function fakeFirestore() {
  const docs = new Map();
  const clone = (d) => JSON.parse(JSON.stringify(d));
  const write = (p, d, o) => docs.set(p, o && o.merge && docs.has(p) ? { ...docs.get(p), ...clone(d) } : clone(d));
  const snap = (p) => ({ id: p.split('/').pop(), exists: docs.has(p), data: () => (docs.has(p) ? clone(docs.get(p)) : undefined), ref: docRef(p) });
  function docRef(p) {
    return {
      id: p.split('/').pop(),
      path: p,
      collection: (n) => colRef(`${p}/${n}`),
      get: async () => snap(p),
      set: async (d, o) => write(p, d, o),
    };
  }
  function colRef(p, q = { filters: [], order: null, lim: Infinity }) {
    return {
      isQuery: true,
      doc: (id = randomUUID()) => docRef(`${p}/${id}`),
      where: (f, op, v) => colRef(p, { ...q, filters: [...q.filters, [f, v]] }),
      orderBy: (f, dir = 'asc') => colRef(p, { ...q, order: [f, dir] }),
      limit: (n) => colRef(p, { ...q, lim: n }),
      get: async () => {
        let list = [...docs.keys()].filter((k) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(snap);
        list = list.filter((d) => q.filters.every(([f, v]) => d.data()[f] === v));
        if (q.order) list.sort((a, b) => (a.data()[q.order[0]] < b.data()[q.order[0]] ? -1 : 1) * (q.order[1] === 'desc' ? -1 : 1));
        list = list.slice(0, q.lim);
        return { docs: list, empty: !list.length, size: list.length };
      },
    };
  }
  const writer = () => {
    const ops = [];
    return {
      ops,
      set: (r, d, o) => ops.push(() => write(r.path, d, o)),
      create: (r, d) => ops.push(() => { if (docs.has(r.path)) throw new Error('exists'); write(r.path, d); }),
      update: (r, d) => ops.push(() => { if (!docs.has(r.path)) throw Object.assign(new Error('missing'), { code: 5 }); write(r.path, d, { merge: true }); }),
    };
  };
  return {
    docs,
    collection: (n) => colRef(n),
    batch: () => { const w = writer(); return { set: (...a) => (w.set(...a), undefined), commit: async () => w.ops.forEach((f) => f()) }; },
    runTransaction: async (fn) => {
      const w = writer();
      const tx = {
        get: (x) => x.get(),
        getAll: (...refs) => Promise.all(refs.map((r) => r.get())),
        set: (...a) => (w.set(...a), tx),
        create: (...a) => (w.create(...a), tx),
        update: (...a) => (w.update(...a), tx),
      };
      const out = await fn(tx);
      w.ops.forEach((f) => f());
      return out;
    },
  };
}
const fake = fakeFirestore();
function firestoreStub(get) {
  return {
    MailerFirestoreSetupError: FakeSetupError,
    mailerFirestore: get,
    mailerTenantDoc: (id) => get().collection('mailerTenants').doc(id),
  };
}
stubs.set('services/mailer-firestore', firestoreStub(() => fake));
const activity = () => [...fake.docs.entries()].filter(([k]) => k.includes('/hrActivity/')).map(([k, v]) => ({ path: k, ...v }));

const hr = load('lib/hr/employees');
const settingsLib = load('lib/hr/settings');
const service = load('services/hr/employees');

const A = randomUUID();
const B = randomUUID();

test('employee rules: name and a valid work email are required; emails lower-cased; dates checked', () => {
  const { cleanEmployeeInput, EmployeeInputError } = hr;
  assert.throws(() => cleanEmployeeInput({ workEmail: 'a@b.example' }), /first name/);
  assert.throws(() => cleanEmployeeInput({ firstName: 'A' }), /work email/);
  assert.throws(() => cleanEmployeeInput({ firstName: 'A', workEmail: 'not-an-email' }), EmployeeInputError);
  assert.throws(() => cleanEmployeeInput({ firstName: 'A', workEmail: 'a@b.example', dateOfJoining: '2027-02-30' }), /Date of joining/);
  assert.throws(() => cleanEmployeeInput({ firstName: 'A', workEmail: 'a@b.example', reportingManagerId: 'x' }), /reporting manager/);
  const self = randomUUID();
  assert.throws(() => cleanEmployeeInput({ firstName: 'A', workEmail: 'a@b.example', buddyId: self }, self), /own manager or buddy/);
  const ok = cleanEmployeeInput({ firstName: '  Neha ', workEmail: ' Neha@Acme.Example ', dateOfJoining: '15/01/2027', employmentType: 'bogus' });
  assert.equal(ok.firstName, 'Neha');
  assert.equal(ok.workEmail, 'neha@acme.example');
  assert.equal(ok.dateOfJoining, '2027-01-15');
  assert.equal(ok.employmentType, 'full_time');
  assert.equal(ok.employmentStatus, 'active');
});

test('CSV import: matches by work email, flags duplicates and bad rows, keeps managers by email', () => {
  const csv = [
    'Employee ID,Name,Email,Department,Date of Joining,Employment Type,Reporting Manager,Status',
    'E1,Neha Kapoor,neha@acme.example,Engineering,2024-04-01,Full-time,,Active',
    'E2,Arjun Rao,ARJUN@acme.example,Engineering,2027-01-15,Intern,neha@acme.example,',
    'E3,Twice,arjun@acme.example,,,,,',
    'E4,Bad Type,bad@acme.example,,,Gig,,',
    ',No Email,,,,,,',
    'E1,Same Id,other@acme.example,,,,,',
    'E9,Self,self@acme.example,,,,self@acme.example,',
  ].join('\n');
  const r = hr.analyzeEmployeeCsv(csv, [{ workEmail: 'neha@acme.example', employeeId: 'E1' }]);
  assert.equal(r.fatalError, null);
  assert.deepEqual(r.counts, { new: 1, update: 1, invalid: 3, duplicate_in_file: 2 });
  assert.equal(r.employees[1].input.employmentType, 'intern');
  assert.equal(r.employees[1].managerEmail, 'neha@acme.example');
  assert.match(hr.analyzeEmployeeCsv('Name\nA', []).fatalError, /Work Email/);
  assert.match(hr.analyzeEmployeeCsv('', []).fatalError, /empty/);
});

test('CSV export imports back (managers by email) and defuses formulas', () => {
  const base = { ...hr.emptyEmployeeInput(), onboardingStatus: 'not_started', createdAt: '', updatedAt: '' };
  const m = { ...base, id: 'm', firstName: 'Neha', lastName: 'K', workEmail: 'neha@acme.example', employeeId: 'E1' };
  const e = { ...base, id: 'e', firstName: '=cmd', workEmail: 'arjun@acme.example', reportingManagerId: 'm', department: 'Eng' };
  const csv = hr.exportEmployeesCsv([m, e]);
  assert.match(csv, /'=cmd/);
  const back = hr.analyzeEmployeeCsv(csv, []);
  assert.equal(back.employees.length, 2);
  assert.equal(back.employees[1].managerEmail, 'neha@acme.example');
  assert.equal(back.employees[0].input.employeeId, 'E1');
});

test('filters and dashboard counts come from the real rows', () => {
  const base = { ...hr.emptyEmployeeInput(), onboardingStatus: 'not_started', createdAt: '', updatedAt: '' };
  const list = [
    { ...base, id: '1', firstName: 'A', workEmail: 'a@x.example', department: 'Eng', dateOfJoining: '2026-12-02', reportingManagerId: '2' },
    { ...base, id: '2', firstName: 'B', workEmail: 'b@x.example', department: 'Eng', dateOfJoining: '2027-01-10' },
    { ...base, id: '3', firstName: 'C', workEmail: 'c@x.example', department: 'Sales', dateOfJoining: '2025-05-05', employmentStatus: 'inactive' },
    { ...base, id: '4', firstName: 'D', workEmail: 'd@x.example', onboardingStatus: 'completed', dateOfJoining: '2026-01-01' },
  ];
  const s = hr.employeeStats(list, '2026-12-30');
  assert.equal(s.total, 4);
  assert.equal(s.active, 3);
  assert.equal(s.newThisMonth, 1);
  assert.equal(s.joiningNext30Days, 1);
  assert.equal(s.completed, 1);
  assert.equal(s.withoutManager, 2);
  assert.deepEqual(s.departments[0], { name: 'Eng', count: 2 });
  assert.deepEqual(hr.filterEmployees(list, { ...hr.NO_FILTERS, department: 'Eng', joinedFrom: '2027-01-01' }).map((e) => e.id), ['2']);
  assert.deepEqual(hr.filterEmployees(list, { ...hr.NO_FILTERS, query: 'C@X' }).map((e) => e.id), ['3']);
});

test('HR settings: valid timezone and emails only', () => {
  assert.equal(settingsLib.cleanHrSettingsInput({}).timezone, 'Asia/Kolkata');
  assert.throws(() => settingsLib.cleanHrSettingsInput({ timezone: 'Mars/Base' }), /timezone/);
  assert.throws(() => settingsLib.cleanHrSettingsInput({ hrContactEmail: 'nope' }), /HR contact/);
  assert.equal(settingsLib.cleanHrSettingsInput({ timezone: 'America/New_York', syncToContacts: false }).syncToContacts, false);
});

test('service: add, edit, no duplicates, and one company never sees or changes another company\'s employees', async () => {
  const neha = await service.saveEmployee(A, A, { firstName: 'Neha', workEmail: 'neha@acme.example', department: 'Eng' });
  await assert.rejects(service.saveEmployee(A, A, { firstName: 'Copy', workEmail: 'NEHA@acme.example' }), /already has this work email/);
  // Company B may use the same address for its own employee — and sees only its own.
  const other = await service.saveEmployee(B, B, { firstName: 'Neha B', workEmail: 'neha@acme.example' });
  assert.deepEqual((await service.listEmployees(A)).map((e) => e.id), [neha.id]);
  assert.deepEqual((await service.listEmployees(B)).map((e) => e.id), [other.id]);
  // B can't edit, deactivate, or pick A's employee as a manager.
  await assert.rejects(service.saveEmployee(B, B, { firstName: 'X', workEmail: 'x@b.example' }, neha.id), /no longer exists/);
  await assert.rejects(service.setEmploymentStatus(B, B, neha.id, 'inactive'), /no longer exists/);
  await assert.rejects(service.saveEmployee(B, B, { firstName: 'Y', workEmail: 'y@b.example', reportingManagerId: neha.id }), /your own employees/);
  assert.equal((await service.listEmployees(A))[0].employmentStatus, 'active');

  const arjun = await service.saveEmployee(A, A, { firstName: 'Arjun', workEmail: 'arjun@acme.example', reportingManagerId: neha.id });
  assert.equal(arjun.reportingManagerId, neha.id);
  const off = await service.setEmploymentStatus(A, A, arjun.id, 'inactive');
  assert.equal(off.employmentStatus, 'inactive');
  await assert.rejects(service.setEmploymentStatus(A, A, arjun.id, 'fired'), /isn't valid/);
  assert.ok(activity().filter((l) => l.companyId === A).map((l) => l.action).includes('employee.status_changed'));
  // Every log entry sits under its own company's document.
  assert.ok(activity().every((l) => l.path.startsWith(`mailerTenants/${l.companyId}/`)));
  // Employee IDs are unique within a company.
  await service.saveEmployee(A, A, { firstName: 'Coded', workEmail: 'coded@acme.example', employeeId: 'E77' });
  await assert.rejects(service.saveEmployee(A, A, { firstName: 'Clash', workEmail: 'clash@acme.example', employeeId: 'E77' }), /employee ID/);
  // Settings round-trip.
  await service.saveHrSettings(A, A, { timezone: 'Europe/London', hrContactEmail: 'hr@acme.example' });
  assert.equal((await service.getHrSettings(A)).timezone, 'Europe/London');
  assert.equal((await service.getHrSettings(B)).timezone, 'Asia/Kolkata');
});

test('service: import adds and updates by work email and links managers listed below their team', async () => {
  const csv = [
    'Name,Work Email,Reporting Manager,Mentor',
    'Sara Khan,sara@acme.example,ravi@acme.example,neha@acme.example',
    'Neha Kapoor,neha@acme.example,,',
    'Ravi Iyer,ravi@acme.example,,',
    'Zed,zed@acme.example,ghost@acme.example,',
  ].join('\n');
  const existing = await service.listEmployees(A);
  const analysis = hr.analyzeEmployeeCsv(csv, existing);
  const r = await service.importEmployees(A, A, analysis.employees);
  assert.equal(r.created, 3);
  await assert.rejects(
    service.importEmployees(A, A, hr.analyzeEmployeeCsv('Employee ID,Name,Work Email\nE77,Other,other@acme.example', []).employees),
    /Employee ID E77/,
  );
  assert.equal(r.updated, 1);
  const byEmail = new Map(r.employees.map((e) => [e.workEmail, e]));
  assert.equal(byEmail.get('sara@acme.example').reportingManagerId, byEmail.get('ravi@acme.example').id);
  assert.equal(byEmail.get('sara@acme.example').buddyId, byEmail.get('neha@acme.example').id);
  assert.equal(byEmail.get('neha@acme.example').lastName, 'Kapoor');
  assert.deepEqual(r.unmatched, [{ workEmail: 'zed@acme.example', field: 'manager', email: 'ghost@acme.example' }]);
  // Company B's list is untouched.
  assert.equal((await service.listEmployees(B)).length, 1);
});

test('service: without Firebase on the server, HR is told what to set up', async () => {
  stubs.set('services/mailer-firestore', firestoreStub(() => { throw new FakeSetupError('no firebase'); }));
  for (const key of [...cache.keys()]) if (key.includes(`${path.sep}services${path.sep}hr`)) cache.delete(key);
  const fresh = load('services/hr/employees');
  await assert.rejects(fresh.listEmployees(A), (err) => err instanceof fresh.HrSetupError && /FIREBASE_PROJECT_ID/.test(err.message));
  stubs.set('services/mailer-firestore', firestoreStub(() => fake));
});

test('employees become Mailer contacts by work email (Employee role, nothing removed, opt-outs kept)', async () => {
  const { LocalStorageMailerRepository, memoryStore } = load('features/mailer/repository/local-storage-repository');
  const repo = new LocalStorageMailerRepository(memoryStore(), () => Date.UTC(2026, 11, 30));
  const data = await repo.load();
  const existing = data.contacts[0];
  await repo.addDoNotEmail('optout@acme.example');
  const r = await repo.upsertEmployeeContacts([
    { firstName: 'New', lastName: 'Hire', email: 'NEW@acme.example', phone: '', department: 'Eng', joiningDate: '2027-01-15', dateOfBirth: '1997-02-03' },
    { firstName: '', lastName: '', email: existing.email, phone: '', department: 'People', joiningDate: '2020-01-01', dateOfBirth: '' },
    { firstName: 'Opt', lastName: 'Out', email: 'optout@acme.example', phone: '', department: '', joiningDate: '', dateOfBirth: '' },
    { firstName: 'Bad', lastName: '', email: 'nope', phone: '', department: '', joiningDate: '', dateOfBirth: '' },
  ]);
  assert.deepEqual(r, { added: 2, updated: 1 });
  const after = await repo.load();
  const hire = after.contacts.find((c) => c.email === 'new@acme.example');
  assert.deepEqual(hire.roles, ['employee']);
  assert.equal(hire.joiningDate, '2027-01-15');
  assert.equal(hire.permission.basis, 'employment');
  const kept = after.contacts.find((c) => c.id === existing.id);
  assert.equal(kept.firstName, existing.firstName);
  assert.equal(kept.department, 'People');
  assert.ok(kept.roles.includes('employee'));
  assert.equal(after.contacts.find((c) => c.email === 'optout@acme.example').subscribed, false);
  assert.equal(after.contacts.length, data.contacts.length + 2);
});
