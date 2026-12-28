// Template reels: storyboards, timing, providers, buying clips. Run with: node --test tests/template-reels.mjs
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { clipPlan, REEL_PROVIDERS } from "../lib/template-reels/providers.ts";
import { buildStoryboard, COVER_SECONDS, reelCaption, reelHashtags, reelTimeline, sectionKind, storyboardProblem } from "../lib/template-reels/storyboard.ts";
import { sceneClip } from "../scripts/template-reels/clips.mjs";

const section = (id, kind) => ({ id, kind, label: id });
const sections = [section("countdown", "countdown"), section("welcome", "welcome"), section("events", "ceremonies"), section("rsvp", "rsvp"), section("guest-details", "details")];
const board = (o = {}) => buildStoryboard({ style: "phone", sections, seconds: 20, language: "English", turn: 0, ai: false, ...o });

test("every style, length and language gives a valid plan that fills the reel exactly", () => {
  for (const style of ["laptop", "phone"]) for (const language of ["English", "Hinglish"]) for (let turn = 0; turn < 12; turn++) for (const seconds of [15, 18, 20, 25]) {
    const plan = board({ style, language, turn, seconds });
    assert.equal(storyboardProblem(plan), null, `${style} ${language} ${turn} ${seconds}`);
    const { parts } = reelTimeline(plan);
    assert.ok(Math.abs(parts.at(-1).to - (seconds - COVER_SECONDS)) < 0.001);
    parts.forEach((part, index) => assert.ok(part.to > part.from && (index === 0 || part.from === parts[index - 1].to)));
    assert.doesNotMatch(reelCaption("Royal Rajasthani", plan), /krushna/i);
  }
});

test("only sections the page has, in page order; laptop and phone start differently; turns vary", () => {
  const ids = board({ seconds: 25 }).scenes[2].beats.map((beat) => beat.section);
  assert.deepEqual(ids, sections.map((one) => one.id).filter((id) => ids.includes(id)));
  assert.notEqual(board({ style: "laptop" }).hook, board().hook);
  assert.notEqual(board({ turn: 1 }).plate, board().plate);
  assert.throws(() => board({ sections: [] }), /No showable section/);
  assert.equal(sectionKind("rsvp-section", "Join us"), "rsvp");
  assert.equal(sectionKind("x", "Hello"), undefined);
});

test("long lines are spoken faster, then refused", () => {
  const plan = board({ seconds: 15 });
  const lines = plan.scenes.flatMap((scene) => scene.beats ?? [scene]).length;
  assert.ok(reelTimeline(plan, Array(lines).fill(14 / lines)).tempo > 1);
  assert.throws(() => reelTimeline(plan, Array(lines).fill(9)), /Shorten them/);
});

test("bad edits are caught", () => {
  const edit = (change) => { const plan = structuredClone(board()); change(plan); return storyboardProblem(plan); };
  assert.match(edit((p) => { p.plate = "desk"; }), /background/);
  assert.match(edit((p) => { p.scenes[0].line = "Other"; }), /must match/);
  assert.match(edit((p) => { p.scenes[2].source = "ai"; }), /first two/);
  assert.match(edit((p) => { p.scenes[2].beats = []; }), /at least one/);
  assert.match(edit((p) => { p.seconds = 40; }), /15 to 25/);
  assert.match(edit((p) => { p.scenes[1].line = " "; }), /needs a line/);
});

test("hashtags are valid", () => { for (const tag of reelHashtags("Punjabi Phulkari v2")) assert.match(tag, /^#[\p{L}\p{N}_]+$/u); });

test("each provider: right request, a price for every model, replies understood", () => {
  for (const [name, provider] of Object.entries(REEL_PROVIDERS)) {
    for (const [model, { usdPerSecond }] of Object.entries(provider.models)) {
      assert.ok(Object.values(usdPerSecond).every((price) => price > 0));
      const plan = clipPlan(name, model, "1080p", 4.3);
      assert.ok(plan.seconds >= 4.3 && plan.usd > 0 && usdPerSecond[plan.quality]);
      const request = provider.start({ ...plan, prompt: "p", image: "aGk=" }, "KEY");
      assert.ok(request.url.startsWith("https://") && !request.url.includes("KEY"));
      assert.ok(JSON.stringify(request.headers).includes("KEY") && JSON.stringify(request.body).includes("aGk="));
    }
    assert.throws(() => clipPlan(name, null, "720p", 60), /can't make/);
    assert.equal(provider.read({}).state === "done", false);
  }
  assert.equal(REEL_PROVIDERS.runway.read({ status: "SUCCEEDED", output: ["https://x.cloudfront.net/a.mp4"] }).url, "https://x.cloudfront.net/a.mp4");
  assert.equal(REEL_PROVIDERS.kling.read({ data: [{ status: "succeeded", outputs: [{ url: "u" }] }] }).url, "u");
  assert.equal(REEL_PROVIDERS.veo.read({ done: true, error: { message: "no" } }).reason, "no");
  assert.equal(REEL_PROVIDERS.xai.read({ status: "done", video: { url: "u" } }).url, "u");
});

test("a clip is paid for once, only after the budget agrees, and only from the provider's own host", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "clips-")), plan = board({ ai: true }), scene = plan.scenes[0];
  process.env.XAI_API_KEY = "test-key";
  const spent = [], asked = [];
  let host = "https://vidgen.x.ai";
  const reply = (body, bytes) => ({ ok: true, status: 200, json: async () => body, arrayBuffer: async () => Uint8Array.from(bytes ?? []).buffer, headers: new Headers({ "content-type": "video/mp4" }) });
  const fetcher = async (url) => { asked.push(String(url)); return String(url).endsWith("/generations") ? reply({ request_id: "r" }) : String(url).includes("/v1/videos/") ? reply({ status: "done", video: { url: `${host}/a.mp4` } }) : reply(null, [...Buffer.from("....ftypisom"), ...Array(20000).fill(1)]); };
  const settings = { provider: "xai", model: null, quality: "720p" };
  const make = (one = scene, spend = async (...args) => { spent.push(args); }) => sceneClip({ board: plan, scene: one, seconds: 3, settings, cacheDir: dir, spend, fetcher, wait: async () => {} });
  try {
    await assert.rejects(make(scene, async () => { throw new Error("over the monthly reel budget"); }), /budget/);
    assert.equal(asked.length, 0);
    const clip = await make();
    assert.ok(readFileSync(clip.file).length > 20000);
    await make();
    assert.equal(spent.length, 1);
    await make({ ...scene, take: 2 });
    assert.equal(spent.length, 2);
    host = "https://evil.example";
    await assert.rejects(make({ ...scene, take: 3 }));
    assert.ok(!asked.some((url) => url.startsWith("https://evil.example")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
