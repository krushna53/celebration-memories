/* eslint-disable @typescript-eslint/no-require-imports */
// The video token rules in the database, on a throwaway in-memory Postgres.
// Needs PGlite, which isn't a dependency: npm i --no-save @electric-sql/pglite, then
//   node --test tests/video-tokens-db.cjs     (skipped when PGlite isn't installed; PGLITE=<path> also works)
let PGlite;
try {
  ({ PGlite } = require(process.env.PGLITE || "@electric-sql/pglite"));
} catch {
  console.log("Skipped: PGlite is not installed.");
  process.exit(0);
}
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { test, before } = require("node:test");
const A = "00000000-0000-4000-8000-00000000000a",
  B = "00000000-0000-4000-8000-00000000000b",
  O = "00000000-0000-4000-8000-00000000000c",
  E = "00000000-0000-4000-8000-0000000000e1",
  E2 = "00000000-0000-4000-8000-0000000000e2";
let d;
const q = async (s, p) => (await d.query(s, p)).rows;
const one = async (s, p) => Object.values((await q(s, p))[0])[0];
const bal = (a) =>
  one(
    "select coalesce((select balance from video_token_wallets where admin_id=$1),0)",
    [a],
  );
const charge = (k, r, e, a, s) =>
  one("select start_video_charge($1,$2,$3,$4,$5)", [k, r, e, a, s]);
const job = (e = E, st = "queued") =>
  one(
    "insert into slideshow_video_jobs(event_id,status) values($1,$2) returning id",
    [e, st],
  );
const buy = async (a, n) => {
  const id = await one(
    "insert into video_token_orders(admin_id,tokens,amount_paise,environment) values($1,$2,19900,'production') returning id",
    [a, n],
  );
  assert.equal(await one("select confirm_video_token_order($1)", [id]), "paid");
  return id;
};
before(async () => {
  d = new PGlite();
  await d.exec(`create role anon;create role authenticated;create role service_role;
create schema auth;create table auth.users(id uuid primary key);
create table admins(id uuid primary key references auth.users on delete cascade,role text);
create table events(id uuid primary key,status text default 'active',slideshow_video_generation_limit int default 1,video_editor_generation_limit int default 0,guest_reel_render_limit int default 0);
create table slideshow_video_jobs(id uuid primary key default gen_random_uuid(),admin_id uuid,event_id uuid references events on delete cascade,status text default 'queued',shotstack_render_id text,error_message text,updated_at timestamptz default now());
create table video_edit_jobs(like slideshow_video_jobs including all);
create table guest_reels(id uuid primary key default gen_random_uuid(),event_id uuid,status text default 'queued',error_message text,render_count int default 1,created_at timestamptz default now(),updated_at timestamptz default now());
create table slideshow_video_generations(id uuid default gen_random_uuid(),event_id uuid,admin_id uuid,created_at timestamptz default now());
create table video_edit_generations(like slideshow_video_generations including all);
insert into auth.users values('${A}'),('${B}'),('${O}');insert into admins values('${A}','client'),('${B}','client'),('${O}','owner');insert into events(id) values('${E}'),('${E2}');
insert into slideshow_video_generations(event_id,admin_id) values('${E}','${A}');insert into guest_reels(event_id,render_count,status) values('${E2}',3,'done');`);
  await d.exec(
    fs.readFileSync(
      require("node:path").join(
        __dirname,
        "../supabase/migrations/20261228100000_video_tokens.sql",
      ),
      "utf8",
    ),
  );
});
test("history counts", async () => {
  assert.equal(
    await one(
      "select count(*)::int from video_charges where kind='guest_reel'",
    ),
    3,
  );
  assert.equal(
    (await charge("slideshow", "h", E, A, 20)).status,
    "insufficient",
  );
});
test("token formula", async () => {
  for (const [s, t] of [
    [1, 1],
    [30, 1],
    [35, 1],
    [35.1, 2],
    [65, 2],
    [66, 3],
    [360, 12],
  ])
    assert.equal(await one("select video_tokens_for($1)", [s]), t);
});
test("free then paid, dup, refund, no refund after done", async () => {
  const j = await job(E2);
  assert.equal((await charge("slideshow", j, E2, A, 20)).status, "free");
  await buy(A, 5);
  const k = await job(E2);
  const c = await charge("slideshow", k, E2, A, 60);
  assert.deepEqual([c.status, c.tokens, c.balance], ["paid", 2, 3]);
  assert.equal((await charge("slideshow", k, E2, A, 60)).status, "duplicate");
  assert.equal(await bal(A), 3);
  await q(
    "update slideshow_video_jobs set status='error',error_message='Payment Required' where id=$1",
    [k],
  );
  assert.equal(await bal(A), 5);
  await q("update slideshow_video_jobs set status='error' where id=$1", [k]);
  assert.equal(await bal(A), 5);
  // failed included video is given back too
  await q("update slideshow_video_jobs set status='error' where id=$1", [j]);
  assert.equal(
    (await charge("slideshow", await job(E2), E2, A, 20)).status,
    "free",
  );
  const m = await job(E2);
  await charge("slideshow", m, E2, A, 20);
  assert.equal(await bal(A), 4);
  await q("update slideshow_video_jobs set status='done' where id=$1", [m]);
  await q("update slideshow_video_jobs set status='error' where id=$1", [m]);
  assert.equal(await bal(A), 4);
});
test("own wallet only, too few tokens, unknown length, owner", async () => {
  const r = await charge("slideshow", "x", E2, B, 20);
  assert.deepEqual([r.status, r.tokens, r.balance], ["insufficient", 1, 0]);
  assert.equal(
    (await charge("slideshow", "x", E2, A, 500)).status,
    "insufficient",
  );
  assert.equal(await bal(A), 4);
  assert.equal(
    (await charge("video_edit", "x", E2, A, null)).status,
    "unknown_length",
  );
  assert.equal((await charge("video_edit", "own", E2, O, null)).status, "free");
  await assert.rejects(charge("slideshow", "y", E2, E2, 20));
});
test("reel re-render charges each time; refund hits the right attempt", async () => {
  const id = await one(
    "insert into guest_reels(event_id) values($1) returning id",
    [E],
  );
  await charge("guest_reel", id + ":1", E, A, 34);
  await q("update guest_reels set status='done' where id=$1", [id]);
  await q("update guest_reels set status='queued',render_count=2 where id=$1", [
    id,
  ]);
  await charge("guest_reel", id + ":2", E, A, 34);
  assert.equal(await bal(A), 2);
  await q("update guest_reels set status='error' where id=$1", [id]);
  assert.equal(await bal(A), 3);
  assert.equal(
    await one("select status from video_charges where ref=$1", [id + ":1"]),
    "charged",
  );
});
test("stuck renders are released; unsent edit can be charged again", async () => {
  const s = await job(E, "rendering");
  await charge("slideshow", s, E, A, 20);
  const v = await one(
    "insert into video_edit_jobs(event_id,status) values($1,'draft') returning id",
    [E],
  );
  await charge("video_edit", v, E, A, 20);
  assert.equal(await bal(A), 1);
  await q("select release_stuck_videos($1)", [E]);
  assert.equal(await bal(A), 1);
  await q(
    "update slideshow_video_jobs set updated_at=now()-interval '25 hours'",
  );
  await q(
    "update video_charges set created_at=now()-interval '16 minutes' where ref=$1",
    [v],
  );
  await q("select release_stuck_videos($1)", [E]);
  assert.equal(await bal(A), 3);
  assert.equal(
    await one("select status from video_edit_jobs where id=$1", [v]),
    "draft",
  );
  assert.equal((await charge("video_edit", v, E, A, 20)).status, "paid");
  assert.equal(await bal(A), 2);
});
test("order paid once; deleted account goes to review; books balance", async () => {
  const id = await buy(B, 5);
  await q("select confirm_video_token_order($1)", [id]);
  assert.equal(await bal(B), 5);
  assert.equal(
    await one("select sum(balance)::int from video_token_wallets"),
    await one(
      "select ((select sum(tokens) from video_token_orders where status='paid')-(select sum(tokens) from video_charges where status='charged'))::int",
    ),
  );
  const o = await one(
    "insert into video_token_orders(admin_id,tokens,amount_paise,environment) values($1,5,19900,'production') returning id",
    [B],
  );
  // Losing dashboard access is reversible: the tokens and their history stay.
  await q("delete from admins where id=$1", [B]);
  assert.equal(await bal(B), 5);
  await q("insert into admins values($1,'client')", [B]);
  assert.equal((await charge("slideshow", "back", E, B, 20)).balance, 4);
  await q("delete from auth.users where id=$1", [B]);
  assert.equal(await bal(B), 0);
  assert.equal(
    await one("select confirm_video_token_order($1)", [o]),
    "review",
  );
  assert.equal(
    await one("select count(*)::int from video_token_orders where id=$1", [id]),
    1,
  );
  assert.equal(
    await one(
      "select has_function_privilege('authenticated','start_video_charge(text,text,uuid,uuid,numeric)','execute')",
    ),
    false,
  );
});
test("before sign-up: 3 videos per draft, however many jobs were created first", async () => {
  const D = "00000000-0000-4000-8000-0000000000e3";
  await q("insert into events(id,status) values($1,'draft')", [D]);
  const claim = (id) => one("select claim_draft_slideshow($1)", [id]);
  const jobs = [];
  for (let i = 0; i < 6; i++) jobs.push(await job(D));
  const got = [];
  for (const id of jobs.slice(0, 5)) got.push(await claim(id));
  assert.deepEqual(got, [true, true, true, false, false]);
  await q("update slideshow_video_jobs set status='error' where id=$1", [jobs[0]]);
  assert.equal(await claim(jobs[1]), false); // already sent
  assert.equal(await claim(jobs[5]), true); // the failed one freed a place
  assert.equal(await claim(await job(E)), false); // not a draft
  // Claimed but never sent on: its place comes back.
  await q("update slideshow_video_jobs set updated_at=now()-interval '16 minutes' where id=$1", [jobs[5]]);
  await q("select release_stuck_videos($1)", [D]);
  assert.equal(await one("select status from slideshow_video_jobs where id=$1", [jobs[5]]), "error");
});
