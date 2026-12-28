/* eslint-disable @typescript-eslint/no-require-imports */
// Monthly AI limits per Event Mailer plan — run with: node --test tests/mailer-ai-limits.cjs
// OpenAI is faked, so this is offline and costs nothing.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { load, stubs, docs, reset } = require('./mailer-fakes.cjs');

let admin, openAi, calls, daily, cached;
stubs.set('services/mailer/terms-gate', { mailerAccount: async () => ({ ok: true, admin }) });
class AiEmailError extends Error {}
class AiSocialError extends Error {}
const ask = async () => { calls += 1; return openAi(); };
stubs.set('lib/mailer/ai-email', { AiEmailError, generateEmailFromPrompt: ask });
stubs.set('lib/mailer/ai-social', { AiSocialError, COPY_TONES: [], generateCelebrationCopy: ask, generateCampaignSocialCopy: ask });
class HolidayInputError extends Error {}
class HolidaySetupError extends Error {}
class HolidayAiError extends Error {}
stubs.set('lib/holidays-ai', { fetchHolidaysWithAi: ask, HolidayAiError });
stubs.set('services/company-holidays', { AI_DAILY_LIMIT: 10, HolidayInputError, HolidaySetupError, cachedAiHolidays: async () => cached, consumeAiSearch: async () => daily, storeAiHolidays: async () => 'now', companyHolidayDays: async () => [] });

const usage = load('services/mailer/plan-usage');
const live = load('services/mailer/live-mailer');
const { usageMonth } = load('lib/mailer/plans');
const ai = load('features/mailer/ai-actions');
const holidays = load('features/mailer/holiday-actions');

const setAi = (t, n, month = usageMonth(Date.now())) => docs.set(`mailerTenants/${t}/usage/${month}`, { emails: 7, ai: n });
const email = () => ai.generateEmailAction({ prompt: 'Diwali', kind: 'announcement' });
const search = (over) => holidays.fetchHolidaysWithAiAction({ year: 2027, countryCode: 'IN', stateCode: null, ...over });

beforeEach(() => {
  reset();
  process.env.NEXT_PUBLIC_MAILER_MODE = 'live';
  admin = { id: 'a', role: 'client' };
  openAi = () => ({ ok: true });
  calls = 0; daily = true; cached = null;
});

test('each plan stops at its own limit without asking OpenAI', async () => {
  for (const [plan, limit] of [['free', 5], ['team', 50], ['business', 150]]) {
    await usage.setPlan('a', plan, 'owner');
    setAi('a', limit - 1);
    calls = 0;
    assert.equal((await email()).success, true);
    const refused = await email();
    assert.equal(refused.success, false);
    assert.match(refused.error, new RegExp(`all ${limit} AI requests`));
    assert.equal(calls, 1);
  }
});

test('every AI feature counts towards the same limit; no plan means Free', async () => {
  await email();
  await ai.generateCelebrationCopyAction({ platform: 'linkedin', kind: 'birthday', names: ['A'], years: [] });
  await ai.generateCampaignSocialCopyAction({ platform: 'instagram' });
  await search();
  assert.equal(await usage.aiUsed('a'), 4);
  assert.equal((await live.runMailerMethod('a', 'planUsage', [])).ai, 4);
  assert.equal((await search()).success, true);
  assert.match((await search()).error, /all 5 AI requests/);
  assert.equal(calls, 5);
});

test('requests at the same moment cannot pass the limit', async () => {
  const results = await Promise.all(Array.from({ length: 12 }, email));
  assert.equal(results.filter((r) => r.success).length, 5);
  assert.equal(calls, 5);
});

test('failed, reused and refused searches are not counted', async () => {
  openAi = () => { throw new AiEmailError('OpenAI is down'); };
  assert.equal((await email()).error, 'OpenAI is down');
  cached = { result: {}, fetchedAt: 'x' };
  assert.equal((await search()).data.cached, true);
  daily = false;
  assert.match((await search({ refresh: true })).error, /today's 10 AI searches/);
  assert.equal(await usage.aiUsed('a'), 0);
});

test('emails and AI requests are counted side by side', async () => {
  setAi('a', 3);
  const r = await usage.reserveEmails('a', 5, { provider: 'shared' });
  assert.equal(await usage.aiUsed('a'), 3);
  await usage.releaseEmails(r, 2);
  await email();
  assert.equal(await usage.aiUsed('a'), 4);
  assert.equal(await usage.emailsUsed('a'), 10);
});

test('a new month starts at zero, companies are separate, and the owner has no limit', async () => {
  setAi('a', 5, '2020-01');
  setAi('b', 5);
  assert.equal((await email()).success, true);
  admin = { id: 'b', role: 'client' };
  assert.equal((await email()).success, false);
  admin = { id: 'b', role: 'owner' };
  assert.equal((await email()).success, true);
  assert.equal(await usage.aiUsed('b'), 5);
});
