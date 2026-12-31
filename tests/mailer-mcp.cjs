/* eslint-disable @typescript-eslint/no-require-imports */
// Event Mailer → Claude connector (MCP). Run with: node --test tests/mailer-mcp.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const file = path.join(__dirname, '..', 'lib', 'mailer', 'mcp.ts');
const m = new Module(file);
m.filename = file;
m._compile(
  ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: file,
  }).outputText,
  file,
);
const { handleMcpMessage, MCP_TOOLS, McpToolError } = m.exports;

const SENDER = '0b9c6f1e-2a3d-4e5f-8a7b-1c2d3e4f5a6b';

function deps(calls = []) {
  return {
    today: () => '2026-12-03',
    occasions: async (from, days) => {
      calls.push(['occasions', from, days]);
      return [
        { date: '2026-12-03', occasion: 'birthday', name: 'Alka Kumari', department: 'Design' },
        { date: '2026-12-20', occasion: 'work_anniversary', name: 'Vinod Kh', department: '', years: 2 },
      ];
    },
    drafts: async (date) => {
      calls.push(['drafts', date]);
      return date === '2026-12-03'
        ? [{ id: 'birthday_2026-12-03', date, kind: 'birthday', people: ['Alka Kumari'], caption: 'Happy Birthday!', status: 'posted', imageUrl: 'https://x/card.jpg', posted: { instagram: 'https://instagram.com/p/1' } }]
        : [];
    },
    prepare: async (date) => {
      calls.push(['prepare', date]);
      if (date === '2026-12-06') return { drafts: [], leftOut: [] };
      if (date === '2026-12-07') return { drafts: [], leftOut: ['Nikita Rao'] };
      return { leftOut: [], drafts: [{ id: `birthday_${date}`, date, kind: 'birthday', people: ['Alka Kumari'], caption: 'Happy Birthday!', status: 'draft', imageUrl: 'https://x/card.jpg', posted: {} }] };
    },
    updateCaption: async (id, caption) => {
      calls.push(['caption', id, caption]);
      return { id, date: '2026-12-05', kind: 'birthday', people: ['Alka Kumari'], caption, status: 'draft', imageUrl: '', posted: {} };
    },
    publish: async (id, networks) => {
      calls.push(['publish', id, networks]);
      if (id === 'birthday_2026-12-01') throw new McpToolError('Already posted there.');
      if (id === 'birthday_2026-12-02') return { id, date: '2026-12-02', kind: 'birthday', people: ['X'], caption: 'c', status: 'draft', imageUrl: '', posted: {}, errors: ["instagram: Instagram didn't accept the post"] };
      return { id, date: '2026-12-05', kind: 'birthday', people: ['Alka Kumari'], caption: 'c', status: 'posted', imageUrl: '', posted: { instagram: 'https://instagram.com/p/9' } };
    },
    previewEmails: async (date) => {
      calls.push(['previewEmails', date]);
      return {
        date,
        workingDay: true,
        nextWorkingDay: null,
        note: null,
        personal: date === '2026-12-03' ? [{ type: 'Birthday greeting', count: 1, names: ['Alka Kumari'] }] : [],
        announcements: date === '2026-12-03' ? [{ type: 'Birthday team announcement', celebrating: ['Alka Kumari'], recipients: 4, alreadySent: 1 }] : [],
      };
    },
    sendEmails: async (date, parts) => {
      calls.push(['sendEmails', date, parts]);
      if (date === '2026-12-01') return [];
      if (date === '2026-12-02') return [{ type: 'Birthday greeting', name: 'X', status: 'failed', error: 'SMTP login failed' }];
      return [
        { type: 'Birthday greeting', name: 'Alka Kumari', status: 'sent' },
        { type: 'Birthday team announcement', name: 'Alka Kumari', status: 'sent', recipients: 4 },
      ];
    },
    connections: async () => {
      calls.push(['connections']);
      return {
        social: [
          { network: 'linkedin', configured: true, connected: true, account: 'Krushna Web Works', expiresAt: '2027-02-10T00:00:00.000Z' },
          { network: 'instagram', configured: true, connected: false, account: null, expiresAt: null },
        ],
        senders: [{ id: SENDER, label: 'Main', senderName: 'HR Team', fromEmail: 'hr@acme.in', isDefault: true, status: 'Not tested yet', help: 'Run Test SMTP Connection to check these settings.', canSend: false }],
        emailSettingsUrl: 'https://everymoment.in/admin/mailer/email-settings',
      };
    },
    connectLink: async (network) => {
      calls.push(['connectLink', network]);
      return `https://everymoment.in/api/mailer/social/connect/${network}?for=t1`;
    },
    verifySender: async (id, to) => {
      calls.push(['verifySender', id, to]);
      return { steps: [{ step: 'Mail server login', ok: true, message: 'ok' }, { step: `Test email to ${to}`, ok: true, message: 'accepted' }], status: 'Domain authentication pending', canSend: true };
    },
  };
}

const call = (name, args, d = deps()) =>
  handleMcpMessage({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } }, d);

test('initialize: echoes a supported protocol version, else the newest; tools capability', async () => {
  const r = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, deps());
  assert.equal(r.result.protocolVersion, '2025-03-26');
  assert.ok(r.result.capabilities.tools);
  const r2 = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, deps());
  assert.equal(r2.result.protocolVersion, '2025-06-18');
});

test('notifications get no reply; unknown method / bad message are errors', async () => {
  assert.equal(await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, deps()), null);
  assert.equal((await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'resources/list' }, deps())).error.code, -32601);
  assert.equal((await handleMcpMessage({ id: 3, method: 'tools/list' }, deps())).error.code, -32600);
  assert.equal((await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'ping' }, deps())).result.constructor, Object);
});

test('tools/list: read tools marked read-only; publish is the only open-world tool', async () => {
  const r = await handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'tools/list' }, deps());
  assert.deepEqual(r.result.tools.map((t) => t.name), ['list_upcoming_occasions', 'list_social_drafts', 'prepare_social_posts', 'update_social_caption', 'publish_social_post', 'preview_occasion_emails', 'send_occasion_emails', 'check_connections', 'get_connect_link', 'verify_email_sender']);
  const byName = Object.fromEntries(MCP_TOOLS.map((t) => [t.name, t]));
  assert.equal(byName.list_social_drafts.annotations.readOnlyHint, true);
  assert.equal(byName.publish_social_post.annotations.readOnlyHint, false);
  assert.deepEqual(MCP_TOOLS.filter((t) => t.annotations.openWorldHint).map((t) => t.name), ['publish_social_post', 'send_occasion_emails', 'verify_email_sender']);
  assert.equal(byName.preview_occasion_emails.annotations.readOnlyHint, true);
  assert.deepEqual(MCP_TOOLS.filter((t) => t.annotations.destructiveHint).map((t) => t.name), ['update_social_caption', 'publish_social_post', 'send_occasion_emails', 'verify_email_sender']);
  for (const tool of MCP_TOOLS) assert.equal(tool.annotations.title, tool.title, tool.name);
  assert.deepEqual(byName.send_occasion_emails.inputSchema.required, ['confirm']);
  assert.deepEqual(byName.publish_social_post.inputSchema.required, ['id', 'confirm']);
});

test('list_upcoming_occasions: defaults to today + 30 days; text has names, no emails', async () => {
  const calls = [];
  const r = await call('list_upcoming_occasions', {}, deps(calls));
  assert.deepEqual(calls, [['occasions', '2026-12-03', 30]]);
  assert.match(r.result.content[0].text, /2 occasion\(s\) from 2026-12-03/);
  assert.match(r.result.content[0].text, /2026-12-20 · Work anniversary \(2 yr\) · Vinod Kh/);
  assert.doesNotMatch(r.result.content[0].text, /@/);
  assert.equal(r.result.structuredContent.occasions.length, 2);
});

test('list_upcoming_occasions: checks from/days', async () => {
  const calls = [];
  await call('list_upcoming_occasions', { from: '2027-02-01', days: 149 }, deps(calls));
  assert.deepEqual(calls, [['occasions', '2027-02-01', 149]]);
  for (const bad of [{ from: '2026-02-30' }, { from: 'tomorrow' }, { days: 400 }, { days: 1.5 }, { days: '10' }]) {
    const r = await call('list_upcoming_occasions', bad);
    assert.equal(r.result.isError, true, JSON.stringify(bad));
  }
});

test('list_social_drafts: shows a day\'s drafts or says how to create them', async () => {
  const r = await call('list_social_drafts', {});
  assert.match(r.result.content[0].text, /birthday · posted · Alka Kumari/);
  assert.match(r.result.content[0].text, /Posted: instagram https:\/\/instagram.com\/p\/1/);
  const empty = await call('list_social_drafts', { date: '2026-12-04' });
  assert.match(empty.result.content[0].text, /No drafts for 2026-12-04/);
});

test('unknown tool is a JSON-RPC error', async () => {
  const r = await call('post_to_instagram', {});
  assert.equal(r.error.code, -32602);
});

test("prepare_social_posts: makes the day's drafts, nothing posted", async () => {
  const calls = [];
  const r = await call('prepare_social_posts', { date: '2026-12-05' }, deps(calls));
  assert.deepEqual(calls, [['prepare', '2026-12-05']]);
  assert.match(r.result.content[0].text, /nothing posted/);
  assert.ok(r.result.content[0].text.includes('[birthday_2026-12-05] birthday · draft · Alka Kumari'));
  assert.ok(r.result.content[0].text.includes('Card: https://x/card.jpg'));
  const none = await call('prepare_social_posts', { date: '2026-12-06' });
  assert.match(none.result.content[0].text, /nothing to post/);
  const left = await call('prepare_social_posts', { date: '2026-12-07' });
  assert.match(left.result.content[0].text, /no record that they agreed to public posts: Nikita Rao/);
  assert.doesNotMatch(left.result.content[0].text, /Nobody has/);
});

test('update_social_caption: checks id and length', async () => {
  const calls = [];
  const r = await call('update_social_caption', { id: 'birthday_2026-12-05', caption: '  Happy day! 🎂\r\n#Team ' }, deps(calls));
  assert.deepEqual(calls, [['caption', 'birthday_2026-12-05', 'Happy day! 🎂\n#Team']]);
  assert.ok(r.result.content[0].text.includes('Caption saved (not posted)'));
  for (const bad of [{ id: 'x', caption: 'hi' }, { id: 'birthday_2026-12-05', caption: '  ' }, { id: 'birthday_2026-12-05', caption: 'a'.repeat(2201) }]) {
    assert.equal((await call('update_social_caption', bad)).result.isError, true);
  }
});

test('publish_social_post: refuses without confirm: true; posts to Instagram by default', async () => {
  const calls = [];
  for (const args of [{ id: 'birthday_2026-12-05' }, { id: 'birthday_2026-12-05', confirm: 'yes' }, { id: 'birthday_2026-12-05', confirm: false }]) {
    const r = await call('publish_social_post', args, deps(calls));
    assert.equal(r.result.isError, true);
    assert.match(r.result.content[0].text, /Not posted/);
  }
  assert.deepEqual(calls, []);

  const ok = await call('publish_social_post', { id: 'birthday_2026-12-05', confirm: true }, deps(calls));
  assert.deepEqual(calls, [['publish', 'birthday_2026-12-05', ['instagram']]]);
  assert.match(ok.result.content[0].text, /Posted ✅/);
  assert.ok(ok.result.content[0].text.includes('instagram https://instagram.com/p/9'));
  assert.equal(ok.result.isError, undefined);

  const bad = await call('publish_social_post', { id: 'birthday_2026-12-05', confirm: true, networks: ['facebook'] });
  assert.equal(bad.result.isError, true);
  const twice = await call('publish_social_post', { id: 'birthday_2026-12-01', confirm: true });
  assert.equal(twice.result.isError, true);
  assert.match(twice.result.content[0].text, /Already posted/);
  const failed = await call('publish_social_post', { id: 'birthday_2026-12-02', confirm: true });
  assert.equal(failed.result.isError, true);
  assert.match(failed.result.content[0].text, /Not posted to instagram: instagram: Instagram didn't accept/);
});

test('preview_occasion_emails: names and counts for the day, defaults to today, sends nothing', async () => {
  const calls = [];
  const r = await call('preview_occasion_emails', {}, deps(calls));
  assert.deepEqual(calls, [['previewEmails', '2026-12-03']]);
  assert.match(r.result.content[0].text, /Birthday greeting: 1 \(Alka Kumari\)/);
  assert.match(r.result.content[0].text, /4 recipient\(s\), 1 already sent/);
  assert.doesNotMatch(r.result.content[0].text, /@/);
  const none = await call('preview_occasion_emails', { date: '2026-12-09' });
  assert.match(none.result.content[0].text, /Nothing is due/);
  const bad = await call('preview_occasion_emails', { date: '2026-13-01' });
  assert.equal(bad.result.isError, true);
});

test('send_occasion_emails: refuses without confirm or for a future day; sends all by default', async () => {
  const calls = [];
  const d = deps(calls);
  const noConfirm = await call('send_occasion_emails', {}, d);
  assert.equal(noConfirm.result.isError, true);
  assert.match(noConfirm.result.content[0].text, /Not sent/);
  const future = await call('send_occasion_emails', { date: '2026-12-04', confirm: true }, d);
  assert.equal(future.result.isError, true);
  const badParts = await call('send_occasion_emails', { parts: 'everyone', confirm: true }, d);
  assert.equal(badParts.result.isError, true);
  assert.deepEqual(calls, []);

  const ok = await call('send_occasion_emails', { confirm: true }, d);
  assert.deepEqual(calls, [['sendEmails', '2026-12-03', 'all']]);
  assert.equal(ok.result.isError, undefined);
  assert.match(ok.result.content[0].text, /Sent ✅/);
  assert.match(ok.result.content[0].text, /Alka Kumari → 4 recipient\(s\)/);

  await call('send_occasion_emails', { parts: 'personal', confirm: true }, d);
  assert.deepEqual(calls[1], ['sendEmails', '2026-12-03', 'personal']);
});

test('send_occasion_emails: says when nothing was due, flags failures', async () => {
  const empty = await call('send_occasion_emails', { date: '2026-12-01', confirm: true });
  assert.match(empty.result.content[0].text, /Nothing sent/);
  const failed = await call('send_occasion_emails', { date: '2026-12-02', confirm: true });
  assert.equal(failed.result.isError, true);
  assert.match(failed.result.content[0].text, /1 of 1 failed.*\n.*SMTP login failed/);
});

test('check_connections: networks and senders, read-only, no secrets', async () => {
  const r = await call('check_connections', {});
  const text = r.result.content[0].text;
  assert.match(text, /LinkedIn: connected as Krushna Web Works \(login expires 2027-02-10\)/);
  assert.match(text, /Instagram: not connected — use get_connect_link/);
  assert.match(text, new RegExp(`HR Team <hr@acme.in> \\(default\\) · Not tested yet — Run Test SMTP`));
  assert.match(text, new RegExp(SENDER));
  assert.equal(MCP_TOOLS.find((t) => t.name === 'check_connections').annotations.readOnlyHint, true);
});

test('get_connect_link: only linkedin / instagram; returns the link and the steps', async () => {
  const calls = [];
  const r = await call('get_connect_link', { network: 'instagram' }, deps(calls));
  assert.deepEqual(calls, [['connectLink', 'instagram']]);
  assert.match(r.result.content[0].text, /connect\/instagram\?for=t1/);
  assert.match(r.result.content[0].text, /click Allow/);
  const bad = await call('get_connect_link', { network: 'facebook' });
  assert.equal(bad.result.isError, true);
});

test('verify_email_sender: needs a sender id, an address and confirm: true', async () => {
  const calls = [];
  const d = deps(calls);
  assert.equal((await call('verify_email_sender', { sender_id: 'x', test_recipient: 'a@b.in', confirm: true }, d)).result.isError, true);
  assert.equal((await call('verify_email_sender', { sender_id: SENDER, test_recipient: 'not-an-email', confirm: true }, d)).result.isError, true);
  const unconfirmed = await call('verify_email_sender', { sender_id: SENDER, test_recipient: 'a@b.in' }, d);
  assert.equal(unconfirmed.result.isError, true);
  assert.match(unconfirmed.result.content[0].text, /Not checked/);
  assert.deepEqual(calls, []);
  const r = await call('verify_email_sender', { sender_id: SENDER, test_recipient: 'a@b.in', confirm: true }, d);
  assert.deepEqual(calls, [['verifySender', SENDER, 'a@b.in']]);
  assert.notEqual(r.result.isError, true);
  assert.match(r.result.content[0].text, /Sender can send emails now/);
});
