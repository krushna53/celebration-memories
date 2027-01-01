// Removing and restoring a vendor, on a throwaway in-memory Postgres.
// Run with: npm i --no-save @electric-sql/pglite && node tests/vendor-removal-db.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
const { PGlite } = await import(process.env.PGLITE ?? "@electric-sql/pglite");
const db = new PGlite();
const [A, B] = [1, 2].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create table public.business_accounts(id uuid primary key, name text);
create table public.business_profiles(account_id uuid, display_name text, is_paused boolean not null default false);
create table public.business_mobile_sessions(token text, business_account_id uuid);
grant all on all tables in schema public to service_role;
insert into public.business_accounts values ('${A}','A'),('${B}','B');
insert into public.business_profiles values ('${A}','live',false),('${A}','self-paused',true),('${B}','other',false);
insert into public.business_mobile_sessions values ('t1','${A}'),('t2','${B}');`);
const sql = fs.readFileSync(new URL("../supabase/migrations/20270101120000_vendor_removal.sql", import.meta.url), "utf8");
await db.exec(sql);
await db.exec(sql); // safe to run twice
const paused = async () => Object.fromEntries((await db.query("select display_name, is_paused from public.business_profiles")).rows.map((r) => [r.display_name, r.is_paused]));
const set = (id, removed) => db.query("select public.set_vendor_removed($1, $2)", [id, removed]);

await db.exec("set role service_role");
await set(A, true);
await set(A, true); // a second click changes nothing
assert.deepEqual(await paused(), { live: true, "self-paused": true, other: false });
assert.deepEqual((await db.query("select token from public.business_mobile_sessions")).rows, [{ token: "t2" }]);
assert.equal((await db.query("select count(*)::int n from public.business_accounts where removed_at is not null")).rows[0].n, 1);
await set(A, false);
assert.deepEqual(await paused(), { live: false, "self-paused": true, other: false });
assert.equal((await db.query("select count(*)::int n from public.business_accounts where removed_at is not null")).rows[0].n, 0);
await assert.rejects(set("00000000-0000-4000-8000-000000000009", true), /No such vendor/);
for (const role of ["anon", "authenticated"]) {
  await db.exec(`reset role; set role ${role}`);
  await assert.rejects(set(A, true), /permission denied/);
}
console.log("vendor removal: ok");
