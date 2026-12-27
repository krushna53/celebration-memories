#!/usr/bin/env node
/**
 * Event Mailer feature video, step 1b: the real Publish screen (live mode
 * only) with demo accounts. Every server call is answered here in the
 * browser, so no account is read and nothing can be posted. Also saves the
 * Claude connector's own replies (lib/mailer/mcp.ts) for demo data.
 * Needs a temporary dev-only page: copy mailer-social-page/*.txt to
 * app/mailer/video-social/page.tsx and .../card/route.ts, then delete it. Run after
 * mailer-capture.mjs; it adds the "social" scene to shots.json.
 */
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(DIR, "../.."), OUT = path.join(DIR, "output/mailer");
const BASE = process.argv[2] ?? "http://localhost:3010", DAY = "2026-11-18";
const ts = createRequire(path.join(ROOT, "x.js"))("typescript");
const mcp = new Module("mcp");
mcp._compile(ts.transpileModule(readFileSync(path.join(ROOT, "lib/mailer/mcp.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, "mcp.js");

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 844 }, deviceScaleFactor: 2 });
await ctx.route((u) => u.protocol.startsWith("http") && u.hostname !== "localhost", (r) => r.abort());
const page = await ctx.newPage();
page.setDefaultTimeout(8000);
await page.clock.install({ time: new Date(`${DAY}T10:30:00+05:30`) });
await page.goto(`${BASE}/mailer/demo`);
await page.getByRole("heading", { name: "Dashboard" }).waitFor({ timeout: 60_000 });
const data = JSON.parse(await page.evaluate(() => localStorage.getItem("everymoment.mailer.v1")));

const id = (first) => data.contacts.find((c) => c.firstName === first).id;
const at = `${DAY}T05:00:00.000Z`;
const post = (kind, name, first, years, caption) => ({
  id: `${kind}_${DAY}`, kind, date: DAY, celebrantIds: [id(first)], celebrantNames: [name], years, caption, captionEdited: false, status: "draft", targets: {}, createdAt: at, updatedAt: at,
  imageUrl: `${BASE}/mailer/video-social/card?k=${kind}&f=square`,
  images: { linkedin: `${BASE}/mailer/video-social/card?k=${kind}&f=linkedin`, instagram: `${BASE}/mailer/video-social/card?k=${kind}&f=instagram` },
});
const posts = [
  post("birthday", "Priya Sharma", "Priya", [], "Happy Birthday, Priya Sharma! 🎂\n\nWishing you a wonderful year ahead, full of joy and success. Thank you for everything you bring to the team.\n\nWith love, Team Acme Industries\n\n#HappyBirthday #TeamCelebration"),
  post("anniversary", "Meera Kapoor", "Meera", [3], "Congratulations, Meera Kapoor, on 3 years with Acme Industries! 🎉\n\nThank you for your hard work and dedication. Here's to many more milestones together.\n\n#WorkAnniversary #TeamCelebration"),
];
const account = (provider) => ({ provider, configured: true, connected: true, name: "Acme Industries", expiresAt: null });
await ctx.route((u) => u.pathname === "/mailer/video-social", (route) => {
  const req = route.request();
  if (!req.headers()["next-action"]) return route.continue();
  const args = JSON.parse(req.postData() || "[]");
  let result = { success: false, error: "Not available in the demo." };
  if (args[0] === "load") result = { success: true, data };
  else if (args[0] === "listSenders") result = { success: true, data: [{ id: "demo", label: "Acme email", senderName: "Team Acme", fromEmail: "hr@acme.example", isDefault: true }] };
  else if (args[0]?.date) result = { success: true, data: { accounts: [account("linkedin"), account("instagram")], settings: { birthdayCaption: "", anniversaryCaption: "" }, posts, leftOut: [] } };
  return route.fulfill({ status: 200, contentType: "text/x-component", body: `0:{"a":"$@1","f":"","b":"development"}\n1:${JSON.stringify(result)}\n` });
});
await page.goto(`${BASE}/mailer/video-social?view=publish`);
await page.addStyleTag({ content: "nextjs-portal,div[aria-hidden=true].fixed.top-0{display:none!important} ::-webkit-scrollbar{display:none}" });
await page.getByText("Publish to").first().waitFor({ timeout: 60_000 });
await page.evaluate(() => {
  let bar = [...document.querySelectorAll("*")].find((e) => !e.children.length && e.textContent.includes("Are you feeling stuck"));
  while (bar && bar.parentElement !== document.body && bar.getBoundingClientRect().width < innerWidth - 20) bar = bar.parentElement;
  if (bar && bar !== document.body) bar.style.display = "none";
});
await page.waitForTimeout(1500);

const shots = [];
const box = async (l) => { const b = l && (await l.boundingBox()); return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
async function shot(cursor, click, weight = 1) {
  const img = `shots/s${shots.length + 1}-social.png`;
  await page.mouse.move(2, 2);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, img) });
  shots.push({ img, cursor: await box(cursor), focus: null, click, weight });
}
const tab = (n) => page.locator("button.-mb-px", { hasText: n });
await shot(page.getByText("Publish to").first(), false, 1.2);
await tab("LinkedIn").evaluate((el) => window.scrollTo(0, scrollY + el.getBoundingClientRect().top - 30));
await shot(tab("LinkedIn"), false, 1.5);
await shot(tab("Instagram"), true, 0.8);
await tab("Instagram").click();
await shot(tab("Instagram"), false, 1.8);
const publish = page.getByRole("button", { name: /^Publish \(/ }).last();
await publish.scrollIntoViewIfNeeded();
await shot(publish, true, 0.9);
await publish.click();
await page.getByRole("dialog").waitFor();
await shot(page.getByRole("dialog").getByRole("button").last(), false, 1.6);
const file = path.join(OUT, "shots.json"), all = JSON.parse(readFileSync(file, "utf8"));
all.scenes.social = shots;
writeFileSync(file, JSON.stringify(all, null, 1));

// What the connector really answers, for the same demo people.
const call = async (name, args) => (await mcp.exports.handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {
  today: () => DAY,
  occasions: async () => [
    { date: DAY, occasion: "birthday", name: "Priya Sharma", department: "" },
    { date: DAY, occasion: "work_anniversary", name: "Meera Kapoor", department: "", years: 3 },
    { date: "2026-11-19", occasion: "birthday", name: "Arjun Nair", department: "" },
    { date: "2026-11-23", occasion: "work_anniversary", name: "Vikram Singh", department: "", years: 2 }],
  previewEmails: async (date) => ({ date, workingDay: true, nextWorkingDay: null, note: null, personal: [{ type: "Birthday greeting", count: 1, names: ["Priya Sharma"] }, { type: "Work anniversary", count: 1, names: ["Meera Kapoor"] }], announcements: [] }),
})).result.content[0].text;
writeFileSync(path.join(OUT, "claude.json"), JSON.stringify([await call("list_upcoming_occasions", { days: 7 }), await call("preview_occasion_emails", {})], null, 1));
console.log(readFileSync(path.join(OUT, "claude.json"), "utf8"));
await browser.close();
