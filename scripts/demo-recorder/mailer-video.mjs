#!/usr/bin/env node
/**
 * Event Mailer feature video, step 2: turns the screenshots from
 * mailer-capture.mjs into a 1920x1080 explainer. Every frame is drawn from
 * the time alone (camera, cursor, captions), so the motion never stutters,
 * and the frames can be rendered by several browser pages side by side.
 *
 * Usage: node mailer-video.mjs                 full video, with and without voice
 *        node mailer-video.mjs --stills 3,20   just those seconds, as PNGs
 *        add --tall to either for the 9:16 phone version
 */
import { chromium } from "playwright";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, "output/mailer");
// The tall version shows a closer, portrait-shaped part of each screen, so text stays readable on a phone.
const TALL = process.argv.includes("--tall");
const [W, H] = TALL ? [1080, 1920] : [1920, 1080];
const WIN = TALL ? { x: 40, y: 400, w: 1000, h: 1160 } : { x: 210, y: 48, w: 1500, h: 844 };
const NAME = `event-mailer-features${TALL ? "-9x16" : ""}`, PART = TALL ? "tall" : "part";
const FPS = 30, WORKERS = 7;
const LEAD = 0.35, TAIL = 0.55;
const ff = (...a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a], { cwd: OUT });

const { view, scenes: shots } = JSON.parse(readFileSync(path.join(OUT, "shots.json"), "utf8"));
const script = JSON.parse(readFileSync(path.join(DIR, "mailer-script.json"), "utf8"));
const claude = JSON.parse(readFileSync(path.join(OUT, "claude.json"), "utf8"));
const esc = (x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;");
let t = 0;
const scenes = script.map((s) => {
  const file = `voice/${s.id}.aiff`;
  const voice = +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { cwd: OUT });
  const dur = Math.max(voice + LEAD + TAIL, (shots[s.id]?.length ?? 0) * 0.55) + (s.id === "outro" ? 1.2 : 0);
  const scene = { ...s, file, start: t, dur, shots: shots[s.id] ?? null };
  t += dur;
  return scene;
});
const TOTAL = Math.round(t * FPS);

const font = (w) => `@font-face{font-family:Poppins;font-weight:${w};src:url(/font/poppins-${w}.woff2)}`;
const html = `<!doctype html><meta charset=utf8><style>
${[400, 500, 600].map(font).join("")}
*{box-sizing:border-box;margin:0}
body{width:1920px;height:1080px;overflow:hidden;font-family:Poppins;color:#1E1B4B;background:radial-gradient(1200px 800px at 12% 0%,#ECEAFE 0%,transparent 65%),radial-gradient(1100px 800px at 95% 100%,#FFE3DB 0%,transparent 65%),#FDF6EC}
#win{position:absolute;left:210px;top:48px;width:1500px;height:844px;border-radius:20px;overflow:hidden;background:#FDF6EC;box-shadow:0 0 0 1px rgba(30,27,75,.10),0 30px 70px -20px rgba(30,27,75,.35)}
#cam{position:absolute;inset:0;transform-origin:0 0}
#cam img{position:absolute;inset:0;width:1500px;height:844px}
#cur{position:absolute;left:0;top:0;width:30px;height:38px;filter:drop-shadow(0 3px 5px rgba(0,0,0,.35))}
#ring{position:absolute;left:0;top:0;width:64px;height:64px;margin:-32px;border-radius:50%;border:4px solid #FF6B57}
#cap{position:absolute;left:210px;right:210px;top:926px;display:flex;align-items:center;gap:26px}
#num{font-size:26px;font-weight:600;color:#fff;background:#4F46E5;border-radius:14px;padding:10px 20px;white-space:nowrap}
#txt{font-size:38px;font-weight:500;letter-spacing:-.4px}
#demo{position:absolute;right:210px;top:1018px;font-size:20px;color:#5b5880}
#bar{position:absolute;left:0;bottom:0;height:6px;background:linear-gradient(90deg,#4F46E5,#FF6B57)}
.card{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.card h1{font-size:112px;font-weight:600;letter-spacing:-3px;line-height:1.1}
.card p{font-size:40px;color:#4a4770;margin-top:20px}
.logo{height:104px;margin-bottom:44px}
#more h2,#trust h2{font-size:64px;font-weight:600;letter-spacing:-1.5px;margin-bottom:52px}
#more ul,#trust ul{list-style:none;padding:0;display:grid;grid-template-columns:680px 680px;gap:28px;text-align:left}
#more li,#trust li{background:#fff;border-radius:24px;padding:34px 38px;box-shadow:0 14px 34px -18px rgba(30,27,75,.35)}
#more b,#trust b{display:block;font-size:34px;font-weight:600}#more span,#trust span{font-size:25px;color:#4a4770}
#trust h2{margin-bottom:0}#trust p{margin:16px 0 48px}
.cols{display:grid;grid-template-columns:600px 860px;gap:36px;align-items:center;text-align:left}
.cols section{background:rgba(255,255,255,.7);border-radius:32px;padding:52px 56px}.cols .us{background:#1E1B4B;color:#fff;padding:64px 68px;box-shadow:0 40px 80px -30px rgba(30,27,75,.6)}
.cols h3{font-size:30px;font-weight:500;color:#5b5880}.cols .us h3{color:#FFB3A6}.cols p{font-size:44px;font-weight:600;line-height:1.2;margin-top:14px;color:inherit}
.cols ul{list-style:none;padding:0;margin-top:40px}.cols li{font-size:32px;padding:20px 0;border-top:1px solid rgba(255,255,255,.18)}
.cc{display:grid;grid-template-columns:600px 900px;gap:70px;align-items:center;text-align:left}
.left h2{font-size:64px;font-weight:600;letter-spacing:-1.5px;line-height:1.1;margin-bottom:44px}
.st{display:flex;gap:22px;align-items:center;font-size:31px;margin-top:26px}.st b{flex:none;width:58px;height:58px;border-radius:50%;background:#4F46E5;color:#fff;font-size:27px;font-weight:600;display:grid;place-items:center}
.chat{background:#fff;border-radius:32px;padding:40px;height:850px;box-shadow:0 34px 80px -30px rgba(30,27,75,.4);display:flex;flex-direction:column;gap:20px}
.m{font-size:25px;line-height:1.5;max-width:800px}.me{align-self:flex-end;background:#1E1B4B;color:#fff;border-radius:22px;padding:14px 26px}
.m i{display:inline-block;font-style:normal;font-size:20px;font-weight:500;color:#4338ca;background:#EEF0FF;border-radius:10px;padding:5px 14px;margin-bottom:10px}
.m pre{font:inherit;font-size:24px;white-space:pre-wrap;background:#FAF7F2;border-radius:18px;padding:16px 24px}.card .m p{font-size:26px;color:#1E1B4B;font-weight:500;margin-top:14px}
.note{position:absolute;bottom:34px;font-size:20px;color:#5b5880}
#pricing h2{font-size:64px;font-weight:600;letter-spacing:-1.5px;margin-bottom:48px}
.plans{display:grid;grid-template-columns:repeat(3,440px);gap:32px;text-align:left}.plans section{background:#fff;border-radius:28px;padding:44px 48px;box-shadow:0 14px 34px -18px rgba(30,27,75,.35)}.plans .us{background:#1E1B4B;color:#fff}
.plans h3{font-size:34px;font-weight:500}.plans strong{display:block;font-size:92px;font-weight:600;letter-spacing:-3px;line-height:1.25;margin-bottom:14px}.plans span{display:block;font-size:29px;margin-top:8px}
.versus{font-size:34px;margin-top:54px;color:#4a4770}.versus b{font-weight:600;color:#1E1B4B}
${TALL ? `
body{width:1080px;height:1920px}
#win{left:40px;top:400px;width:1000px;height:1160px;border-radius:28px}
#cap{left:60px;right:60px;top:150px;height:220px;flex-direction:column;align-items:flex-start;justify-content:center;gap:20px}
#num{font-size:36px}#txt{font-size:52px;line-height:1.2}
#demo{left:0;right:0;top:1586px;text-align:center;font-size:26px}
#bar{height:10px}#cur{width:42px;height:53px}
.card{padding:0 60px}.card h1{font-size:124px}.card p{font-size:46px}.logo{height:120px}
.note{bottom:250px;left:70px;right:70px;font-size:26px;line-height:1.4}
#more h2,#trust h2,#pricing h2,.left h2{font-size:80px;line-height:1.1}
#more ul,#trust ul{grid-template-columns:920px;gap:30px}#more li,#trust li{padding:42px 46px}#more b,#trust b{font-size:44px}#more span,#trust span{font-size:34px}
.cols{grid-template-columns:940px;gap:40px}.cols section,.cols .us{padding:56px 60px}.cols h3{font-size:38px}.cols p{font-size:56px}.cols li{font-size:41px;padding:26px 0}
.cc{grid-template-columns:960px;gap:44px}.left h2{margin-bottom:26px}.st{font-size:38px;margin-top:20px}
#claude{padding-bottom:170px}
.chat{height:auto;padding:38px;gap:20px}.m{font-size:32px;max-width:884px}.m i{font-size:26px}.m pre{font-size:29px}.card .m p{font-size:33px}
.plans{grid-template-columns:920px;gap:26px}.plans section{display:grid;grid-template-columns:1fr auto;align-items:center;padding:34px 50px}.plans h3{font-size:44px}.plans strong{grid-row:1/4;grid-column:2;font-size:104px;margin:0}.plans span{grid-column:1;font-size:34px}
.versus{font-size:42px;line-height:1.35;margin-top:46px}.versus b{display:block}` : ""}
</style>
<div id=win><div id=cam></div></div>
<svg id=cur viewBox="0 0 30 38"><path d="M3 2v27l7-6 5 12 6-2.600-5-11.800h9.500z" fill="#1E1B4B" stroke="#fff" stroke-width="2.500" stroke-linejoin="round"/></svg><div id=ring></div>
<div id=cap><div id=num></div><div id=txt></div></div><div id=demo>Demo data. Sending and results are simulated.</div>
<div class=card id=intro><img class=logo src=/logo.svg><h1>Event Mailer</h1><p>Email campaigns for company events, clients and teams</p></div>
<div class=card id=trust><h2>Privacy built in</h2><p>Designed with GDPR and India's DPDP Act in mind</p><ul>
<li><b>Recorded reasons</b><span>Why you may email each new contact</span></li>
<li><b>Lasting unsubscribes</b><span>They stay, even after a new import</span></li>
<li><b>One person's data</b><span>Download or delete it on request</span></li>
<li><b>Automatic clean-up</b><span>Old sending records deleted for you</span></li></ul>
<div class=note>These tools support compliance. Each company is still responsible for following the law.</div></div>
<div class=card id=claude><div class=cc><div class=left><h2>Use it from Claude</h2>
<div class=st><b>1</b><span>Add Event Mailer as a connector</span></div><div class=st><b>2</b><span>Sign in and allow access</span></div><div class=st><b>3</b><span>Ask in your own words</span></div></div>
<div class=chat><div class="m me">Any celebrations this week?</div><div class=m><i>Upcoming birthdays &amp; work anniversaries</i><pre>${esc(claude[0])}</pre></div>
<div class="m me">Prepare today's emails</div><div class=m><i>Preview a day's birthday / anniversary emails</i><pre>${esc(claude[1])}</pre><p>Shall I send these 2 emails?</p></div></div></div>
<div class=note>Illustrated chat. The answers are the connector's own replies for demo data.</div></div>
<div class=card id=compare><div class=cols><section><h3>Many other email campaign products</h3><p>Built for marketing newsletters</p></section><section class=us><h3>Event Mailer</h3><p>Built for company people and celebrations</p><ul><li>Birthday and work anniversary emails</li><li>Reminds HR the day before a birthday</li><li>Sends from your company's own address</li></ul></section></div></div>
<div class=card id=more><h2>Also in Event Mailer</h2><ul>
<li><b>Holiday calendar</b><span>Your company's days off for the year</span></li>
<li><b>Templates</b><span>Save a design once and reuse it</span></li>
<li><b>HTML editor</b><span>Design the whole email yourself</span></li>
<li><b>Your mail server</b><span>Gmail, Microsoft 365, SES or any SMTP</span></li></ul></div>
<div class=card id=pricing><h2>Simple monthly pricing</h2><div class=plans>
<section><h3>Free</h3><strong>₹0</strong><span>50 contacts</span><span>50 emails a month</span></section>
<section><h3>Team</h3><strong>₹399</strong><span>250 contacts</span><span>1,000 emails a month</span></section>
<section class=us><h3>Business</h3><strong>₹699</strong><span>500 contacts</span><span>3,000 emails a month</span></section></div>
<div class=versus>One leading email campaign product, for up to 500 contacts: <b>₹845 a month</b></div>
<div class=note>Its entry paid plan at a 12-month introductory price, with 5,000 emails a month. Checked 26 December 2026.</div></div>
<div class=card id=outro><img class=logo src=/logo.svg style="height:150px"><h1 style="font-size:84px">Every Moment Matters.</h1></div>
<div id=bar></div>
<script>
const S=${JSON.stringify(scenes)},V=${JSON.stringify(view)},WIN=${JSON.stringify(WIN)},TALL=${TALL},TOTAL=${t};
const $=i=>document.getElementById(i),cam=$("cam"),clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const ease=x=>{x=clamp(x);return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2},mix=(a,b,k)=>a+(b-a)*k;
// One flat list of steps: each picture with its start, length, camera and pointer.
const steps=[];
// Only load the screenshots this page will draw: all of them at once is about 1 GB.
const [FROM,TO]=(location.hash.slice(1)||"0,1e9").split(",").map(Number);
for(const s of S){if(!s.shots)continue;const sum=s.shots.reduce((n,x)=>n+x.weight,0);let at=s.start;
 s.shots.forEach((x,i)=>{const d=s.dur*x.weight/sum,el=new Image;if(at<TO+1&&at+d>FROM-1)el.src="/"+x.img;cam.append(el);
  let c={x:0,y:0,z:1};const f=x.focus;
  if(f){const z=clamp(Math.min(V.width*.86/f.w,V.height*.86/f.h),1,1.55);
   c={z,x:clamp(f.x+f.w/2-V.width/2/z,0,V.width-V.width/z),y:clamp(f.y+f.h/2-V.height/2/z,0,V.height-V.height/z)}}
  let end=c;
  if(TALL){const h=V.height,vw=z=>WIN.w/z,vh=z=>WIN.h/z,min=WIN.h/h,q=x.cursor;
   const fit=(cx,cy,z)=>({z,x:clamp(cx-vw(z)/2,0,V.width-vw(z)),y:clamp(cy-vh(z)/2,0,h-vh(z))});
   const wide=/(01-|29-|s1-|s2-|s4-)/.test(x.img); // worth panning across; the rest hold still
   if(wide){const y=f?f.y+f.h/2:h/2;c=fit(292+vw(min)/2,y,min);end=fit(V.width,y,min)}
   else if(f&&f.w<1000)end=c=fit(f.x+f.w/2,f.y+f.h/2,clamp(WIN.w*.94/f.w,min,2));
   else{const qx=q?q.x+q.w/2:656;end=c=fit(qx<292?0:qx>940?qx:292+vw(min)/2,h/2,min)}}
  const p=x.cursor;steps.push({at,d,el,c,end,first:i===0,click:x.click,p:p?{x:p.x+Math.min(p.w*.6,p.w-10),y:p.y+p.h*.6}:null});at+=d})}
window.ready=Promise.all([...document.images].filter(i=>i.src).map(i=>i.decode())).then(()=>document.fonts.ready);
window.draw=t=>{
 const s=S.findLast(s=>t>=s.start)||S[0],k=t-s.start,out=S.at(-1)===s?1:clamp((s.dur-k)/.3),show=ease(k/.45);
 for(const id of ["intro","trust","claude","compare","more","pricing","outro"]){const e=$(id);e.style.display=s.id===id?"flex":"none";
  e.style.opacity=id==="intro"&&k<.45?show:Math.min(show,out);e.style.transform="translateY("+(1-show)*26+"px)"}
 $("more").querySelectorAll("li").forEach((li,i)=>{const a=ease((k-1.2-i*1.75)/.6);li.style.opacity=a;li.style.transform="translateY("+(1-a)*24+"px)"});
 $("trust").querySelectorAll("li").forEach((li,i)=>{const a=ease((k-[5.6,8.6,10.2,10.7][i])/.6);li.style.opacity=a;li.style.transform="translateY("+(1-a)*24+"px)"});
 $("claude").querySelectorAll(".st").forEach((e,i)=>{const a=ease((k-.6-i*.9)/.6);e.style.opacity=a;e.style.transform="translateY("+(1-a)*20+"px)"});
 $("claude").querySelectorAll(".m").forEach((e,i)=>{const a=ease((k-[1.5,2.7,6.2,7.2][i])/.5);e.style.opacity=a;e.style.transform="translateY("+(1-a)*20+"px)"});
 $("compare").querySelectorAll("section.us").forEach(e=>{const a=ease((k-4.6)/.7);e.style.opacity=a;e.style.transform="translateX("+(1-a)*50+"px)"});
 $("compare").querySelectorAll("li").forEach((li,i)=>{li.style.opacity=ease((k-8.9-i*2)/.5)});
 $("pricing").querySelectorAll("section").forEach((e,i)=>{const a=ease((k-[.4,3.2,6.8][i])/.6);e.style.opacity=a;e.style.transform="translateY("+(1-a)*24+"px)"});
 for(const e of $("pricing").querySelectorAll(".versus,.note"))e.style.opacity=ease((k-12)/.6);
 const app=!!s.shots;for(const id of ["win","cap","demo","cur","ring"])$(id).style.display=app?(id==="cap"?"flex":"block"):"none";
 $("bar").style.width=100*t/TOTAL+"%";
 if(!app)return;
 const i=steps.findLastIndex(x=>t>=x.at-1e-6),x=steps[i],prev=steps[i-1],q=t-x.at,adj=prev&&Math.abs(prev.at+prev.d-x.at)<1e-3;
 // Pictures: quick dissolve on a new screen, straight cut inside one.
 steps.forEach((y,j)=>{y.el.style.display=j===i||(j===i-1&&adj&&q<.3)?"block":"none";y.el.style.opacity=j===i&&adj&&x.first?clamp(q/.3):1});
 // Camera glides from the previous framing.
 const m=ease(q/Math.min(.9,x.d*.7)),a=adj?prev.end:x.c,pan=ease((q-.7)/Math.max(.6,x.d-1.1)),z=mix(a.z,x.c.z,m),cx=mix(a.x,mix(x.c.x,x.end.x,pan),m),cy=mix(a.y,x.c.y,m);
 cam.style.transform="scale("+z+") translate("+-cx+"px,"+-cy+"px)";
 // Pointer: arrives by 60% of the step, presses near its end.
 const from=(adj&&prev.p)||{x:1100,y:700},to=x.p||from,g=ease(q/(x.d*.6)),px=mix(from.x,to.x,g),py=mix(from.y,to.y,g);
 const sx=WIN.x+(px-cx)*z,sy=WIN.y+(py-cy)*z,press=x.click?clamp((q-x.d+.32)/.32):0;
 $("cur").style.transform="translate("+(sx-3)+"px,"+(sy-2)+"px) scale("+(press>0?1-.16*Math.sin(press*Math.PI):1)+")";
 $("ring").style.opacity=press>0?1-press:0;$("ring").style.transform="translate("+sx+"px,"+sy+"px) scale("+(.35+press)+")";
 $("demo").textContent=s.id==="social"?"Demo accounts and data. Nothing was posted.":"Demo data. Sending and results are simulated.";$("num").textContent=s.title;$("txt").textContent=s.caption;$("cap").style.opacity=Math.min(show,out);
 if(k<.5&&S[S.indexOf(s)-1]&&!S[S.indexOf(s)-1].shots){$("win").style.opacity=show}else $("win").style.opacity=S[S.indexOf(s)+1]?.shots?1:out;
 const inside=sx>WIN.x&&sx<WIN.x+WIN.w-20&&sy>WIN.y&&sy<WIN.y+WIN.h-20;
 $("cur").style.opacity=TALL&&!inside?0:$("win").style.opacity;$("demo").style.opacity=$("win").style.opacity;
};
</script>`;

const types = { ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  const u = req.url;
  if (u === "/") return res.setHeader("content-type", "text/html").end(html);
  const file = u === "/logo.svg" ? path.join(DIR, "assets/everymoment-logo.svg")
    : u.startsWith("/font/") ? path.join(DIR, "../../lib/font-files", path.basename(u))
    : u.startsWith("/shots/") ? path.join(OUT, "shots", path.basename(u)) : null;
  if (!file) return res.writeHead(404).end();
  res.setHeader("content-type", types[path.extname(file)]).end(readFileSync(file));
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const open = async (from = 0, to = 1e9) => {
  const p = await browser.newPage({ viewport: { width: W, height: H } });
  p.on("pageerror", (e) => { console.error("stage error:", e.message); process.exitCode = 1; });
  await p.goto(`${url}#${from},${to}`);
  await p.evaluate(() => window.ready.then(() => 0));
  return p;
};

const only = process.argv.indexOf("--stills");
if (only > 0) {
  mkdirSync(path.join(OUT, "stills"), { recursive: true });
  const p = await open();
  for (const s of process.argv[only + 1].split(",")) {
    await p.evaluate((x) => window.draw(x), +s);
    await p.screenshot({ path: path.join(OUT, "stills", `${TALL ? "tall-" : ""}${s.padStart(6, "0")}.png`) });
  }
} else {
  const size = Math.ceil(TOTAL / WORKERS);
  await Promise.all(Array.from({ length: WORKERS }, async (_, w) => {
    const p = await open((w * size) / FPS, ((w + 1) * size) / FPS);
    const enc = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", `${FPS}`, "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-threads", "2", `${PART}${w}.mp4`], { cwd: OUT, stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((r, j) => enc.on("close", (c) => (c ? j(new Error(`ffmpeg ${c}`)) : r())));
    for (let f = w * size; f < Math.min(TOTAL, (w + 1) * size); f++) {
      await p.evaluate((x) => window.draw(x), f / FPS);
      if (!enc.stdin.write(await p.screenshot({ type: "jpeg", quality: 95 }))) await new Promise((r) => enc.stdin.once("drain", r));
    }
    enc.stdin.end();
    await done;
  }));
  writeFileSync(path.join(OUT, `${PART}s.txt`), Array.from({ length: WORKERS }, (_, w) => `file ${PART}${w}.mp4`).join("\n"));
  ff("-f", "concat", "-i", `${PART}s.txt`, "-c", "copy", "-movflags", "+faststart", `${NAME}-silent.mp4`);
  const inputs = scenes.flatMap((s) => ["-i", s.file]);
  const delays = scenes.map((s, i) => `[${i + 1}]aresample=48000,adelay=${Math.round((s.start + LEAD) * 1000)}:all=1[a${i}]`);
  ff("-i", `${NAME}-silent.mp4`, ...inputs, "-filter_complex", `${delays.join(";")};${scenes.map((_, i) => `[a${i}]`).join("")}amix=inputs=${scenes.length}:normalize=0,loudnorm=I=-16:TP=-1.5,apad[a]`, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-t", `${TOTAL / FPS}`, "-movflags", "+faststart", `${NAME}.mp4`);
}
await browser.close();
server.close();
console.log(`${(TOTAL / FPS).toFixed(1)}s`, scenes.map((s) => `${s.id}@${s.start.toFixed(1)}`).join(" "));
