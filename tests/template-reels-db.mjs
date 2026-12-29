// Limits, approvals and hand-over of template reels, on a throwaway in-memory Postgres.
// Run with: npm i --no-save @electric-sql/pglite && node tests/template-reels-db.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
const { PGlite } = await import(process.env.PGLITE ?? "@electric-sql/pglite");
const db = new PGlite(), A = "00000000-0000-0000-0000-000000000001";
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); insert into auth.users values ('${A}');
create schema cron; create function cron.schedule(a text,b text,c text) returns int language sql as 'select 1';
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
for (const file of ["20261228130000_marketing_manager.sql", "20261228160000_template_reels.sql"]) await db.exec(fs.readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
const q = async (s, p = []) => (await db.query(s, p)).rows, one = async (s, p) => Object.values((await q(s, p))[0])[0];
const fails = (s, p, re) => assert.rejects(q(s, p), (error) => { assert.match(error.message, re); return true; });
let n = 0; const t = async (name, f) => { await f(); n++; console.log("ok", name); };
const design = (hash = "h1", id = "royal-rajasthani") => JSON.stringify({ template_id: id, name: "Royal Rajasthani", preview_path: `/weddings/designs/${id}`, config: { bride: "A", groom: "V" }, config_hash: hash });
const approveDesign = (hash, force = false, id) => one("select template_reels_approve_design($1::jsonb,$2,$3)", [design(hash, id), A, force]);
const claim = () => one("select template_reels_claim()");
const result = (checks = [{ id: "screen", ok: true, blocking: true }]) => JSON.stringify({ storyboard: { hook: "h" }, provider: "photo", seconds: 20, video_path: "a.mp4", cover_path: "a.jpg", shots: [], checks, qa_score: 100, caption: "A caption long enough to pass", hashtags: ["#A"] });
const finish = (job, checks) => q("select template_reels_finish($1,$2::timestamptz,$3::jsonb)", [job.reel.id, job.reel.claimed_at, result(checks)]);
const reel = async (id) => (await q("select * from template_reels where id=$1", [id]))[0];
const post = (o = {}) => JSON.stringify({ title: "Royal Rajasthani: laptop reel", angle: "angle", caption: "A caption long enough to pass " + Math.random(), hashtags: ["#A"], destination_url: "https://everymoment.in/weddings/designs", claims: [{ claim: "x", url: "y" }], scheduled_at: new Date(Date.now() + 864e5).toISOString(), ...o });
let laptop, phone;

await t("approving a design queues a laptop and a phone reel; the same design isn't queued twice", async () => {
  await approveDesign("h1");
  assert.deepEqual((await q("select style from template_reels order by style")).map((r) => r.style), ["laptop", "phone"]);
  await fails("select template_reels_approve_design($1::jsonb,$2,false)", [design("h1"), A], /already has its reels/);
});
await t("the worker gets one job each, and an old claim can't finish", async () => {
  laptop = await claim(); phone = await claim();
  assert.deepEqual([laptop.reel.style, phone.reel.style], ["laptop", "phone"]); assert.equal(await claim(), null);
  assert.equal(laptop.version.config.bride, "A"); assert.equal(laptop.settings.voice, "none");
  await fails("select template_reels_finish($1,$2::timestamptz,$3::jsonb)", [laptop.reel.id, "2020-01-01", result()], /Another worker/);
});
await t("no spending without a budget, never over it", async () => {
  const spend = (amount) => q("select template_reels_spend($1,'xai','k',$2)", [laptop.reel.id, amount]);
  await assert.rejects(spend(1), /monthly reel budget/);
  await q("update template_reel_settings set monthly_budget_inr=100"); await spend(60); await assert.rejects(spend(41), /monthly reel budget/); await spend(40);
});
await t("nothing is approved before it is made, or with a failed check", async () => {
  await fails("select template_reels_approve($1,$2)", [laptop.reel.id, A], /not waiting for review/);
  await finish(laptop); await finish(phone, [{ id: "screen", ok: false, blocking: true }, { id: "voice", ok: false, blocking: false }]);
  assert.equal((await reel(laptop.reel.id)).status, "review");
  await fails("select template_reels_approve($1,$2)", [phone.reel.id, A], /quality check failed/);
});
await t("a finished video can't be swapped; its caption can change", async () => {
  await fails("update template_reels set video_path='b.mp4' where id=$1", [laptop.reel.id], /can't be changed/);
  await q("update template_reels set caption='New words' where id=$1", [laptop.reel.id]);
});
await t("scheduling needs approval, then makes exactly one approved Instagram post", async () => {
  await fails("select template_reels_schedule($1,$2,$3::jsonb)", [laptop.reel.id, A, post()], /Approve the reel first/);
  await fails("update template_reels set status='approved' where id=$1", [laptop.reel.id], /by the owner/);
  await q("select template_reels_approve($1,$2)", [laptop.reel.id, A]);
  await fails("select template_reels_schedule($1,$2,$3::jsonb)", [laptop.reel.id, A, post({ scheduled_at: "2020-01-01" })], /past/);
  assert.equal((await reel(laptop.reel.id)).status, "approved");
  await q("select template_reels_schedule($1,$2,$3::jsonb)", [laptop.reel.id, A, post()]);
  const [row] = await q("select status,channel,format,media from reels_publishing_calendar");
  assert.deepEqual([row.status, row.channel, row.format, row.media[0].asset_id], ["approved", "instagram", "reel", `template-reel:${laptop.reel.id}`]);
  await fails("select template_reels_schedule($1,$2,$3::jsonb)", [laptop.reel.id, A, post()], /Approve the reel first/);
});
await t("editing the post in the marketing manager needs a new approval; rejecting it frees the reel", async () => {
  await q("update reels_publishing_calendar set caption=caption||' changed'"); assert.equal(await one("select status from reels_publishing_calendar"), "ready");
  await q("select marketing_reject_post(id,'no') from reels_publishing_calendar");
  const freed = await reel(laptop.reel.id); assert.deepEqual([freed.status, freed.post_id], ["approved", null]);
});
await t("an edit is a new take with its own plan; the old one stays; one at a time", async () => {
  const id = await one("select template_reels_new_take($1,'{\"hook\":\"new\"}',$2,$3)", [phone.reel.id, "", []]);
  await fails("select template_reels_new_take($1,null,'','{}')", [phone.reel.id], /already being made/);
  const job = await claim(); assert.equal(job.reel.id, id); assert.deepEqual([job.reel.take, job.reel.storyboard.hook], [2, "new"]); assert.equal((await reel(phone.reel.id)).video_path, "a.mp4");
  await q("select template_reels_fail($1,$2::timestamptz,'boom')", [id, job.reel.claimed_at]); assert.equal((await reel(id)).status, "failed");
  await q("select template_reels_retry($1)", [id]); assert.equal((await reel(id)).status, "queued");
});
await t("a worker that dies gives the job back, three times", async () => {
  for (let i = 0; i < 3; i++) { assert.ok(await claim()); await q("update template_reels set claimed_at=now()-interval '1 hour' where status='rendering'"); }
  assert.equal(await claim(), null); assert.equal(await one("select count(*)::int from template_reels where status='failed'"), 1);
});
await t("a changed design is a new version; old reels stay with the old one; the monthly limit holds", async () => {
  await approveDesign("h2"); assert.deepEqual((await q("select version from template_reel_versions order by 1")).map((r) => r.version), [1, 2]);
  assert.equal((await q("select v.version from template_reels r join template_reel_versions v on v.id=r.version_id where r.id=$1", [laptop.reel.id]))[0].version, 1);
  await q("update template_reel_settings set monthly_reel_limit=6"); await fails("select template_reels_approve_design($1::jsonb,$2,true)", [design("h3"), A], /limit of 6 reels/);
  assert.equal(await one("select count(*)::int from template_reel_versions"), 2);
});
await t("the public can't call or read any of it", async () => {
  for (const role of ["anon", "authenticated"]) {
    assert.equal(await one(`select count(*)::int from pg_proc where proname like 'template\\_reel%' and has_function_privilege('${role}',oid,'execute')`), 0);
    assert.equal(await one("select count(*)::int from pg_class where relname like 'template\\_reel%' and relkind='r' and not relrowsecurity"), 0);
  }
  assert.equal(await one("select count(*)::int from pg_proc where proname like 'template\\_reel%' and not has_function_privilege('service_role',oid,'execute')"), 0);
});
console.log(`${n} passed`);
