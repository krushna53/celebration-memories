#!/usr/bin/env node
/**
 * Event Mailer feature video, step 1: drives the no-login demo page
 * (/mailer/demo: fictional contacts, simulated sending) with Playwright and
 * saves 2x screenshots plus where each control sits (output/mailer/shots.json).
 * Step 2 is mailer-video.mjs.
 *
 * Usage: node mailer-capture.mjs [http://localhost:3010]
 */
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, "output/mailer");
const BASE = process.argv[2] ?? "http://localhost:3010";
const VIEW = { width: 1500, height: 844 };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2 });
// Nothing leaves this computer while recording.
await ctx.route((u) => u.protocol.startsWith("http") && u.hostname !== "localhost", (r) => r.abort());
const page = await ctx.newPage();
page.on("dialog", (d) => d.accept());
// Ten days after Diwali 2026, matching the demo campaign's story.
await page.clock.install({ time: new Date("2026-11-18T10:30:00+05:30") });
await page.goto(`${BASE}/mailer/demo`, { waitUntil: "domcontentloaded" });
await page.getByRole("heading", { name: "Dashboard" }).waitFor({ timeout: 60_000 });
// Site-wide help bar, dev badge and the page's own notice; "Mock mode" and "Simulated" labels stay.
await page.evaluate(() => {
  document.querySelector("nextjs-portal")?.remove();
  const hide = (text, up) => {
    const el = [...document.querySelectorAll("p,span,strong")].find((e) => e.textContent.trim().startsWith(text));
    const box = el?.closest(up);
    if (box) box.style.display = "none";
  };
  hide("Event Mailer demo", "p");
  let bar = [...document.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent.includes("Are you feeling stuck"));
  while (bar && bar.parentElement !== document.body && !(bar.getBoundingClientRect().width >= innerWidth - 20)) bar = bar.parentElement;
  if (bar && bar !== document.body) bar.style.display = "none";
});
await page.addStyleTag({ content: "html{scroll-behavior:auto!important} nextjs-portal,div[aria-hidden=true].fixed.top-0{display:none!important} ::-webkit-scrollbar{display:none} input,textarea{caret-color:transparent}" });
await page.waitForTimeout(800);

const scenes = {};
let n = 0;
async function box(target) {
  if (!target) return null;
  const list = Array.isArray(target) ? target : [target];
  const boxes = (await Promise.all(list.map((l) => l.boundingBox()))).filter(Boolean);
  if (boxes.length !== list.length) throw new Error("a control is missing on screen");
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.width)) - x, h: Math.max(...boxes.map((b) => b.y + b.height)) - y };
}
/** One picture. `cursor` is where the pointer rests; `click` shows a press at the end. */
async function shot(scene, { cursor, focus, click = false, weight = 1 } = {}) {
  const img = `shots/${String(++n).padStart(2, "0")}-${scene}.png`;
  await page.mouse.move(2, 2);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, img) });
  (scenes[scene] ??= []).push({ img, cursor: await box(cursor), focus: await box(focus), click, weight });
}
const scrollTo = async (loc, top = 90) => {
  await loc.evaluate((el, t) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - t), top);
  await page.waitForTimeout(250);
};
const btn = (name, exact = false) => page.getByRole("button", { name, exact });
const nav = (name) => page.getByRole("navigation", { name: "Mailer" }).getByRole("button", { name, exact: true });
const main = page.locator("main").last();

// Dashboard
await shot("dashboard", { cursor: main.getByText("Recent Campaigns"), weight: 1.2 });
await shot("dashboard", { cursor: nav("Contacts"), click: true });

// Contacts + CSV import
await nav("Contacts").click();
await shot("contacts", { cursor: main.getByText("Company", { exact: true }).first(), weight: 1.5 });
await shot("contacts", { cursor: btn("Import CSV"), click: true });
await btn("Import CSV").click();
const dialog = page.getByRole("dialog");
await shot("import", { cursor: dialog.getByText("Choose a .csv file"), click: true, focus: dialog });
await dialog.locator("input[type=file]").setInputFiles(path.join(DIR, "mailer-demo-contacts.csv"));
await page.waitForTimeout(400);
await dialog.evaluate((el) => { for (const e of [el, ...el.querySelectorAll("*")]) if (e.scrollHeight > e.clientHeight + 4) e.scrollTop = e.scrollHeight; });
const reason = dialog.locator("#imp-perm-basis");
await shot("import", { cursor: reason, click: true, focus: dialog });
await reason.selectOption({ index: 1 });
await dialog.locator("#imp-perm-source").fill("Client onboarding form");
const importBtn = dialog.getByRole("button", { name: /^Import \d+/ });
await shot("import", { cursor: importBtn, click: true, focus: dialog, weight: 1.4 });
await importBtn.click();
await dialog.getByText("Import complete").waitFor();
await shot("import", { cursor: dialog.getByRole("button", { name: "Done" }), focus: dialog, weight: 1.2 });
await dialog.getByRole("button", { name: "Done" }).click();

// New campaign
await nav("Dashboard").click();
await page.evaluate(() => window.scrollTo(0, 0));
await shot("pick", { cursor: btn("New Campaign"), click: true, weight: 0.8 });
await btn("New Campaign").click();
const invite = dialog.getByRole("button", { name: /Event Invitation/ });
await shot("pick", { cursor: invite, click: true, focus: dialog, weight: 1.6 });
await invite.click();
await page.locator("#c-name").waitFor();

// Editor: details + audience
const col = page.locator("#c-name").locator("xpath=ancestor::div[contains(@class,'space-y-4')][1]");
await page.locator("#c-name").fill("Client Appreciation Dinner");
await shot("audience", { cursor: page.locator("#c-event"), click: true });
await page.locator("#c-event").selectOption("demo-event-client-dinner");
for (const s of ["Tea", "Team Ac", "Team Acme"]) {
  await page.locator("#c-sender").fill(s);
  await shot("audience", { cursor: page.locator("#c-sender"), weight: 0.22 });
}
const clients = btn(/^Key Clients/), leaders = btn(/^Leadership Team/);
const audienceCard = [page.getByText("Audience", { exact: true }), btn(/^Pick contacts/), leaders];
await shot("audience", { cursor: clients, click: true, focus: audienceCard, weight: 0.8 });
await clients.click();
await shot("audience", { cursor: leaders, click: true, focus: audienceCard, weight: 0.9 });
await leaders.click();
await shot("audience", { cursor: leaders, focus: audienceCard, weight: 1.6 });

// Personalised preview
const as = page.getByLabel("Preview as"), frame = page.locator("iframe[title='Email preview']");
await scrollTo(page.getByText("Preview", { exact: true }).first(), 40);
const people = await as.locator("option").evaluateAll((o) => o.slice(0, 4).map((x) => x.value));
await shot("preview", { cursor: as, click: true, focus: [as, frame], weight: 1.4 });
for (const id of people.slice(1, 3)) {
  await as.selectOption(id);
  await page.waitForTimeout(300);
  await shot("preview", { cursor: as, focus: [as, frame], weight: 0.8, click: true });
}
await shot("preview", { cursor: btn("Phone width"), click: true, focus: [as, frame], weight: 0.8 });
await btn("Phone width").click();
await page.waitForTimeout(500);
await shot("preview", { cursor: btn("Phone width"), focus: [as, frame], weight: 1.3 });
await btn("Desktop width").click();
await page.waitForTimeout(400);

// Writing styles
await scrollTo(page.locator("#c-subject"), 60);
const personal = page.getByRole("radio", { name: "Personal letter" });
await shot("write", { cursor: page.locator("#c-body"), weight: 1 });
await shot("write", { cursor: personal, click: true, weight: 0.8 });
await personal.click();
await shot("write", { cursor: personal, weight: 1.3 });
await shot("write", { cursor: btn("Generate with AI"), weight: 1.3, focus: [btn("Generate with AI"), page.locator("#c-subject")] });
await page.getByRole("radio", { name: "Designed" }).click();

// Send (simulated) and per-person results
await page.evaluate(() => window.scrollTo(0, 0));
await shot("send", { cursor: btn("Send (simulated)"), click: true, weight: 0.9 });
await btn("Send (simulated)").click();
await shot("send", { cursor: dialog.getByRole("button", { name: "Simulate send" }), click: true, focus: dialog, weight: 1.1 });
await dialog.getByRole("button", { name: "Simulate send" }).click();
await main.getByText("Recipient status").waitFor();
await page.waitForTimeout(500);
await page.evaluate(() => window.scrollTo(0, 0));
await shot("send", { cursor: main.getByText("Recipient status"), weight: 1.4 });
await scrollTo(main.getByText("Recipient status"), 60);
await shot("send", { cursor: main.getByRole("button", { name: /^Recipients/ }), weight: 1.6 });

// Automations
await nav("Automations").click();
await page.evaluate(() => window.scrollTo(0, 0));
await page.getByPlaceholder("ABC Technologies HR Team").fill("Acme HR Team");
await scrollTo(page.getByText("Birthday greeting", { exact: true }), 60);
const toggles = main.locator("label:has(input.peer)");
const count = await toggles.count();
for (let i = 0; i < count; i++) {
  await shot("automations", { cursor: toggles.nth(i).locator("input + span"), click: true, weight: 0.55 });
  await toggles.nth(i).click();
}
await shot("automations", { cursor: toggles.nth(count - 1).locator("input + span"), weight: 0.6 });
await main.getByRole("button", { name: /^Save/ }).first().click();
await page.waitForTimeout(500);
const previewBtn = main.getByRole("button", { name: "Preview", exact: true });
await scrollTo(page.getByRole("heading", { name: "Run now" }), 120);
await shot("runnow", { cursor: previewBtn, click: true, weight: 0.8 });
await previewBtn.click();
await main.getByText("— what would go").waitFor();
await page.waitForTimeout(300);
await shot("runnow", { cursor: main.getByRole("button", { name: "Confirm & simulate" }), focus: [page.getByRole("heading", { name: "Run now" }), main.getByRole("button", { name: "Confirm & simulate" }), previewBtn], weight: 2 });

// Brand
await nav("Brand Settings").click();
await page.evaluate(() => window.scrollTo(0, 0));
await shot("brand", { cursor: page.locator("#brand-primary"), click: true, weight: 0.9 });
await page.locator("#brand-primary").fill("#4F46E5");
await shot("brand", { cursor: page.locator("#brand-secondary"), click: true, weight: 0.9 });
await page.locator("#brand-secondary").fill("#0F766E");
await shot("brand", { cursor: main.getByRole("button", { name: "Save", exact: true }), click: true, weight: 1 });
await main.getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(400);
await nav("Campaigns").click();
await shot("brand", { cursor: main.getByText("All Campaigns"), weight: 1.1 });

// Data & privacy: one person's data, public-post consent, automatic deletion
await nav("Data & privacy").click();
await page.evaluate(() => window.scrollTo(0, 0));
const request = main.locator("#p-email");
await request.fill("ananya.iyer@globex.example");
const download = btn("Download their data"), erase = btn("Delete their data");
await shot("privacy", { cursor: download, click: true, focus: [main.getByRole("heading", { name: /person.s request/ }), request, erase], weight: 1 });
await download.click();
await main.getByText(/^Downloaded/).waitFor();
await erase.click();
await dialog.waitFor();
await shot("privacy", { cursor: dialog.getByRole("button", { name: "Delete permanently" }), focus: dialog, weight: 1.2 });
await dialog.getByRole("button", { name: "Cancel" }).click();
const posts = main.getByRole("heading", { name: /^Public posts/ }), tick = main.locator("li label", { has: page.locator("input[type=checkbox]") }).first();
await scrollTo(posts, 60);
await shot("privacy", { cursor: tick.locator("input"), click: true, focus: [posts, tick], weight: 0.9 });
await tick.locator("input").click();
await page.waitForTimeout(400);
await shot("privacy", { cursor: tick.locator("input"), focus: [posts, tick], weight: 0.8 });
const keep = main.locator("#p-retention"), old = main.getByRole("heading", { name: "Delete old records automatically" });
await scrollTo(old, 300);
await keep.selectOption("12");
await shot("privacy", { cursor: old.locator("xpath=..").getByRole("button", { name: "Save" }), click: true, focus: [old, keep], weight: 1.2 });

writeFileSync(path.join(OUT, "shots.json"), JSON.stringify({ view: VIEW, scenes }, null, 1));
await browser.close();
console.log(`${n} shots`, Object.fromEntries(Object.entries(scenes).map(([k, v]) => [k, v.length])));
