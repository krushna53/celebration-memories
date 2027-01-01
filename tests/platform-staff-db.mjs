// Who may read the account lists, on a throwaway in-memory Postgres.
// Run with: npm i --no-save @electric-sql/pglite && node tests/platform-staff-db.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
const { PGlite } = await import(process.env.PGLITE ?? "@electric-sql/pglite");
const db = new PGlite();
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const [OWNER, EVENT_ADMIN, BUSINESS_ADMIN, HOST, COMPANY, VENDOR, NEW_HOST] = [1, 2, 3, 4, 5, 6, 7].map(id);

// Stand-ins for what Supabase and earlier migrations provide.
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema event_security;
grant usage on schema auth, event_security, public to authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to authenticated;
create table auth.users(id uuid primary key, email varchar, raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), last_sign_in_at timestamptz);
create table public.admins(id uuid primary key references auth.users(id) on delete cascade, email text, name text, role text);
create table public.business_accounts(id uuid primary key, name text);
create table public.business_profiles(account_id uuid, display_name text, created_at timestamptz default now());
create table public.events(id uuid primary key, honoree_name text, owner_user_id uuid);
create table public.admin_event_memberships(admin_id uuid, event_id uuid, role text);
insert into auth.users(id, email, raw_user_meta_data, last_sign_in_at) values
 ('${OWNER}','owner@x','{"signup_role":"business_owner"}',now()), ('${EVENT_ADMIN}','ea@x','{}',now()), ('${BUSINESS_ADMIN}','ba@x','{}',now()),
 ('${HOST}','host@x','{}',now()), ('${COMPANY}','co@x','{"signup_role":"business_owner"}',now()), ('${VENDOR}','vendor@x','{}',null),
 ('${NEW_HOST}','new@x','{"signup_role":"event_owner"}',null);
insert into public.admins select id, email, email, case when id = '${OWNER}' then 'owner' else 'client' end from auth.users where id not in ('${VENDOR}','${NEW_HOST}');
insert into public.business_accounts values ('${VENDOR}','Vendor');
insert into public.business_profiles(account_id, display_name) values ('${VENDOR}','Studio One');
insert into public.events values ('${id(8)}','Veda','${HOST}');
insert into public.admin_event_memberships values ('${HOST}','${id(8)}','client');`);
await db.exec(fs.readFileSync(new URL("../supabase/migrations/20261231120000_platform_staff.sql", import.meta.url), "utf8"));
await db.query("insert into platform_staff(admin_id, area) values ($1,'event'), ($2,'business')", [EVENT_ADMIN, BUSINESS_ADMIN]);

async function as(user, sql, params = [], role = "authenticated") {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${user ?? ""}', false);`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec("reset role"); }
}
const list = async (user, area) => (await as(user, "select * from list_platform_accounts($1)", [area]));
const emails = (rows) => rows.map((r) => r.email).sort();

for (const user of [OWNER, BUSINESS_ADMIN]) {
  const rows = await list(user, "business");
  assert.deepEqual(emails(rows), ["co@x", "vendor@x"]);
  assert.deepEqual(rows.find((r) => r.email === "vendor@x").labels, ["Studio One"]);
}
for (const user of [OWNER, EVENT_ADMIN]) {
  const rows = await list(user, "event");
  assert.deepEqual(emails(rows), ["host@x", "new@x"]);
  assert.deepEqual(rows.map((r) => r.kinds[0]).sort(), ["host", "no_event"]);
}
console.log("ok owner and the right staff see each list, without the owner in it");

for (const [user, area] of [[EVENT_ADMIN, "business"], [BUSINESS_ADMIN, "event"], [HOST, "event"], [COMPANY, "business"], [null, "event"]])
  await assert.rejects(list(user, area), /do not have access/);
await assert.rejects(list(OWNER, "all"), /Unknown area/);
await assert.rejects(as(null, "select * from list_platform_accounts('event')", [], "anon"), /permission denied/);
console.log("ok everyone else is refused");

await assert.rejects(as(HOST, "insert into platform_staff(admin_id, area) values ($1,'business')", [HOST]), /permission denied/);
await assert.rejects(as(HOST, "select * from platform_staff"), /permission denied/);
console.log("ok nobody can appoint themselves");

await db.query("delete from platform_staff where admin_id = $1", [BUSINESS_ADMIN]);
await assert.rejects(list(BUSINESS_ADMIN, "business"), /do not have access/);
await db.query("delete from admins where id = $1", [EVENT_ADMIN]);
assert.equal((await db.query("select 1 from platform_staff")).rows.length, 0);
console.log("ok a removed role or login stops working at once");
