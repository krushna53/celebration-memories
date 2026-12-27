// Approval gates of the AI Marketing Manager, on a throwaway in-memory Postgres.
// Run with: npm i --no-save @electric-sql/pglite && node tests/marketing-manager-db.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
const { PGlite } = await import(process.env.PGLITE ?? "@electric-sql/pglite");
const db=new PGlite();
// Stand-ins for what Supabase provides.
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);
insert into auth.users values ('00000000-0000-0000-0000-000000000001');
create schema cron; create table cron.job(name text,schedule text,command text); create function cron.schedule(a text,b text,c text) returns int language sql as 'insert into cron.job values(a,b,c); select 1';`);
await db.exec(fs.readFileSync(new URL("../supabase/migrations/20261228100000_marketing_manager.sql",import.meta.url),"utf8")); const A='00000000-0000-0000-0000-000000000001';
const q=async(s,p=[])=>(await db.query(s,p)).rows;
const one=async(s,p)=>Object.values((await q(s,p))[0])[0];
const fails=async(s,p,re)=>{await assert.rejects(q(s,p),e=>{assert.match(e.message,re);return true})};
let n=0; const t=async(name,f)=>{await f();n++;console.log("ok",name)};
const page=(k,h,status=200)=>({key:k,url:"https://everymoment.in"+k,status,hash:h,name:k,description:"d",priority:80,evidence:{}});
const scan=p=>one("select marketing_record_scan($1::jsonb)",[JSON.stringify(p)]);
const later=(d=3)=>new Date(Date.now()+d*864e5).toISOString();
const post=(o={})=>({channel:"linkedin",format:"text",title:"RSVP mistakes",angle:"a"+Math.random(),caption:"A caption long enough to pass "+Math.random(),destination_url:"https://everymoment.in/online-rsvp",claims:[{claim:"x",url:"y"}],scheduled_at:later(),...o});
const submit=o=>one("select marketing_submit_post($1::jsonb)",[JSON.stringify(post(o))]);
const row=async id=>(await q("select *,marketing_fingerprint(p) fp,marketing_production_fingerprint(p) pfp from reels_publishing_calendar p where id=$1",[id]))[0];
const approve=async id=>q("select marketing_approve_publishing($1,$2,$3)",[id,A,(await row(id)).fp]);

await t("scan: baseline, new, updated, removed on second miss, outage ignored",async()=>{
  let r=await scan([page("/a","1"),page("/b","1"),page("/c","1"),page("/d","1")]); assert.equal(r.baseline,true); assert.deepEqual(r.new,[]);
  r=await scan([page("/a","2"),page("/b","1"),page("/c","1"),page("/e","1")]); assert.deepEqual(r.new,["/e"]); assert.deepEqual(r.updated,["/a"]); assert.deepEqual(r.removed,[]);
  r=await scan([page("/a","2"),page("/b","1"),page("/c","1"),page("/e","1")]); assert.deepEqual([r.new,r.updated,r.removed],[[],[],["/d"]]);
  r=await scan([page("/a","2"),page("/b","",500),page("/c","1"),page("/e","1")]); assert.equal(r.errors.length,1);
  assert.equal(await one("select change_status from everymoment_product_discoveries where discovery_key='/b'"),"unchanged");
  await fails("select marketing_record_scan($1::jsonb)",[JSON.stringify([page("/a","",0)])],/Scan ignored/);
});
await t("feature from code only is unverified and can't be promoted",async()=>{
  const id=await one("select marketing_record_feature($1::jsonb)",[JSON.stringify({key:"x",name:"X",page_url:"https://everymoment.in/a",evidence:{commit:"abc"}})]);
  await fails("select marketing_submit_post($1::jsonb)",[JSON.stringify(post({discovery_id:id}))],/Not verified/);
  await one("select marketing_record_feature($1::jsonb)",[JSON.stringify({key:"x",name:"X",page_url:"https://everymoment.in/a",evidence:{commit:"abc",live_quote:"X is here"}})]);
  await submit({discovery_id:id,angle:"same"});
  await fails("select marketing_submit_post($1::jsonb)",[JSON.stringify(post({discovery_id:id,angle:"Same"}))],/angle/);
});
await t("bad drafts refused",async()=>{
  const bad=(o,re)=>fails("select marketing_submit_post($1::jsonb)",[JSON.stringify(post(o))],re);
  await bad({caption:"Made by Krushna Web Works, call today"},/check/); await bad({destination_url:"https://everymoment.in.evil.com/"},/destination/);
  await bad({claims:[]},/claims/); await bad({scheduled_at:"2020-01-01T00:00:00Z"},/past/); await bad({channel:"instagram"},/check/);
});
await q("update marketing_automation_settings set enabled=true");
await t("gate 2: no approval, no Buffer",async()=>{
  const id=await submit(); 
  await fails("select marketing_claim_post($1)",[id],/not approved/);
  await fails("update reels_publishing_calendar set status='approved' where id=$1",[id],/no publishing approval/);
  await fails("insert into reels_buffer_posts values($1,'b0','c')",[id],/Only an approved/);
  await approve(id);
  await q("update reels_publishing_calendar set caption=caption||' edited' where id=$1",[id]); assert.equal((await row(id)).status,"ready");
  await fails("select marketing_approve_publishing($1,$2,'stale')",[id,A],/changed since/);
  await approve(id); assert.equal((await one("select marketing_approved_queue()")).length,1);
  await q("select marketing_claim_post($1)",[id]); await fails("select marketing_claim_post($1)",[id],/Already claimed/);
  await fails("update reels_publishing_calendar set caption=caption||'x' where id=$1",[id],/being sent/);
  await q("select marketing_record_scheduled($1,'b1','c1')",[id]); assert.equal((await row(id)).status,"scheduled");
  await q("select marketing_record_published('b1','https://x',$1::jsonb)",[JSON.stringify({views:10})]); assert.equal((await row(id)).status,"published");
});
await t("three failures then stop; pause stops claims",async()=>{
  const id=await submit(); await approve(id);
  for(let i=0;i<3;i++){await q("select marketing_claim_post($1)",[id]);await q("select marketing_record_failure($1,'boom')",[id]);}
  assert.equal((await row(id)).status,"failed"); await fails("select marketing_claim_post($1)",[id],/not approved/);
  const b=await submit(); await approve(b); await q("update marketing_automation_settings set enabled=false");
  await fails("select marketing_claim_post($1)",[b],/paused/); assert.equal((await one("select marketing_approved_queue()")).length,0); await q("update marketing_automation_settings set enabled=true");
});
const cost=(usd)=>[{provider:"fal",item:"avatar",quantity:10,unit:"second",unit_cost_usd:usd/10,price_source:"https://fal.ai"}];
await t("gate 1: no spend or media without approval, never over amount or budget",async()=>{
  const id=await submit({channel:"instagram",format:"reel",script:[{a:1}],cost_estimates:cost(10)});
  assert.equal((await row(id)).status,"idea");
  await fails("insert into reels_provider_usage(post_id,provider,cost_inr) values($1,'fal',5)",[id],/No production approval/);
  await fails("select marketing_attach_media($1,'[{\"asset_id\":\"1\"}]')",[id],/cannot take media/);
  await q("select marketing_approve_production($1,$2,$3)",[id,A,(await row(id)).pfp]);
  await q("insert into reels_provider_usage(post_id,provider,cost_inr) values($1,'fal',800)",[id]);
  await fails("insert into reels_provider_usage(post_id,provider,cost_inr) values($1,'fal',101)",[id],/exceed/);
  await q("select marketing_attach_media($1,'[{\"asset_id\":\"1\"}]')",[id]); assert.equal((await row(id)).status,"ready");
  const big=await submit({channel:"instagram",format:"reel",cost_estimates:cost(30)});
  await fails("select marketing_approve_production($1,$2,$3)",[big,A,(await row(big)).pfp],/monthly budget/);
  assert.equal(Number(await one("select marketing_month_committed_inr()")),900);
  const c=await submit({channel:"instagram",format:"reel",cost_estimates:cost(5)}); const old=(await row(c)).pfp;
  await q("select marketing_approve_production($1,$2,$3)",[c,A,old]); await q("update reels_publishing_calendar set script='[1]' where id=$1",[c]);
  await fails("insert into reels_provider_usage(post_id,provider,cost_inr) values($1,'fal',1)",[c],/No production approval/);
});
await t("brief, privileges, schedule",async()=>{
  const b=await one("select marketing_agent_brief()"); assert.ok(b.settings&&!("cron_secret" in b.settings)); assert.ok(b.recent_posts.length);
  assert.equal(await one("select has_function_privilege('anon','marketing_claim_post(uuid)','execute')"),false);
  assert.equal(await one("select has_function_privilege('service_role','marketing_claim_post(uuid)','execute')"),true);
  assert.equal(await one("select count(*)::int from pg_tables where schemaname='public' and not rowsecurity"),0);
  assert.equal(await one("select schedule from cron.job"),"30 0 * * 1");
});
await t("owner edits need a fresh approval; dashboard shows it all without the secret",async()=>{
  const id=await submit(); await approve(id);
  await q("select marketing_edit_post($1,$2,$3,$4)",[id,"A new caption, long enough",["#rsvp"],later(5)]); assert.equal((await row(id)).status,"ready");
  await fails("select marketing_edit_post($1,$2,$3,$4)",[id,"A new caption, long enough",[],"2020-01-01"],/future/);
  const d=await one("select marketing_dashboard()"); const p=d.posts.find(x=>x.id===id); assert.equal(p.fingerprint,(await row(id)).fp);
  assert.ok(!JSON.stringify(d).includes("cron_secret")); assert.ok(d.reports.length&&d.discoveries.length);
  const ig=await submit({channel:"instagram",format:"reel",caption:"x".repeat(2185)+Math.random()}).catch(e=>e); assert.match(ig.message,/2,200/);
  await q("select marketing_reject_post($1,'too salesy')",[id]); assert.equal((await row(id)).rejection_note,"too salesy");
});
console.log(n,"groups passed");
