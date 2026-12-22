// The money brakes on Grok: the envelope film's daily cap and the per-IP limit on the paid endpoints.
// A fake xAI and an in-memory store; nothing is sent anywhere.
import test from "node:test";
import assert from "node:assert/strict";
import { serveEnvelopeVideo } from "../../sacred-garden/lib/envelope-video-service.mjs";
import { tooManyRequests } from "../lib/rate-limit.mjs";

const JPEG = `data:image/jpeg;base64,${Buffer.from([255, 216, 255, 224, 0, 16]).toString("base64")}`;
const ORIGIN = "http://localhost:3000";

function setup(dailyLimit) {
  const data = new Map();
  const store = {
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => { data.set(k, v); },
    claim: async (k, v) => (data.has(k) ? false : (data.set(k, v), true)),
  };
  let calls = 0;
  const fetcher = async () => { calls += 1; return Response.json({ data: [{ b64_json: "AAAA", mime_type: "image/png" }] }); };
  const deps = { store, films: { get: async () => null, set: async () => {} }, apiKey: "test-key", allowLocalAccess: true, dailyLimit, fetcher, now: Date.UTC(2026, 11, 22, 10) };
  const post = (action, body) => serveEnvelopeVideo(new Request(`${ORIGIN}/api/envelope-video/${action}`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify(body) }), deps);
  const seal = async (letters) => {
    const quote = await (await post("quote", { letters })).json();
    return post("seal", { token: quote.token, confirmed: true, image: JPEG });
  };
  return { seal, calls: () => calls, deps };
}

test("the envelope film stops calling Grok once the daily limit is used up", async () => {
  const { seal, calls } = setup(2);
  assert.equal((await seal("A & B")).status, 200);
  assert.equal((await seal("C & D")).status, 200);
  const third = await seal("E & F");
  assert.equal(third.status, 429);
  assert.match((await third.json()).error, /limit of 2/);
  assert.equal(calls(), 2, "no paid call after the cap");
});

test("the daily limit starts again the next day, and 0 means no cap", async () => {
  const day = setup(1);
  assert.equal((await day.seal("A & B")).status, 200);
  assert.equal((await day.seal("C & D")).status, 429);
  day.deps.now += 24 * 3600 * 1000;
  assert.equal((await day.seal("C & D")).status, 200);

  const open = setup(0);
  for (const letters of ["A & B", "C & D", "E & F"]) assert.equal((await open.seal(letters)).status, 200);
  assert.equal(open.calls(), 3);
});

test("config tells the page the daily limit", async () => {
  const { deps } = setup(20);
  const config = await (await serveEnvelopeVideo(new Request(`${ORIGIN}/api/envelope-video/config`), deps)).json();
  assert.equal(config.dailyLimit, 20);
});

test("more than the limit of POSTs from one IP in a minute gets a 429; GETs never count", () => {
  const req = (method, ip) => new Request(`${ORIGIN}/api/ai-video/x`, { method, headers: { "x-forwarded-for": ip } });
  const now = 1_000_000;
  for (let i = 0; i < 3; i += 1) assert.equal(tooManyRequests(req("POST", "9.9.9.1"), { limit: 3, now }), null);
  assert.equal(tooManyRequests(req("POST", "9.9.9.1"), { limit: 3, now })?.status, 429);
  assert.equal(tooManyRequests(req("POST", "9.9.9.2"), { limit: 3, now }), null, "another IP is not affected");
  assert.equal(tooManyRequests(req("GET", "9.9.9.1"), { limit: 3, now }), null);
  assert.equal(tooManyRequests(req("POST", "9.9.9.1"), { limit: 3, now: now + 61_000 }), null, "a minute later it is allowed again");
});
