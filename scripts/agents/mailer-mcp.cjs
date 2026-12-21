#!/usr/bin/env node
/**
 * Talks to the Event Mailer's MCP endpoint (app/api/mcp/route.ts) on the
 * local dev server, for the occasion-mailer agent (.claude/agents/).
 *
 *   node scripts/agents/mailer-mcp.cjs occasions [--from YYYY-MM-DD] [--days N]
 *   node scripts/agents/mailer-mcp.cjs preview   [--date YYYY-MM-DD]
 *   node scripts/agents/mailer-mcp.cjs send      [--date YYYY-MM-DD] [--parts all|personal|announcements] --confirm
 *   node scripts/agents/mailer-mcp.cjs connections   (LinkedIn / Instagram / email sender status, read-only)
 *   node scripts/agents/mailer-mcp.cjs connect-link --network linkedin|instagram   (link the admin opens to approve)
 *
 * `send` really emails people and refuses to run without --confirm.
 * The token is read from .env.local (MAILER_MCP_TOKEN) and is never printed.
 * Needs the dev server running (`npm run dev`); override the URL with
 * MAILER_MCP_URL (default http://localhost:3000/api/mcp).
 */
const fs = require("fs");
const path = require("path");

const URL_DEFAULT = "http://localhost:3000/api/mcp";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function readToken() {
  const envFile = path.join(__dirname, "..", "..", ".env.local");
  let text;
  try {
    text = fs.readFileSync(envFile, "utf8");
  } catch {
    fail(".env.local not found.");
  }
  const line = text.split(/\r?\n/).find((l) => l.startsWith("MAILER_MCP_TOKEN="));
  const token = line ? line.slice("MAILER_MCP_TOKEN=".length).trim().replace(/^["']|["']$/g, "") : "";
  if (token.length < 32) fail("MAILER_MCP_TOKEN is not set in .env.local (needs 32+ characters).");
  return token;
}

function fail(msg) {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

function buildCall(command) {
  if (command === "occasions") {
    const args = {};
    const from = arg("from");
    const days = arg("days");
    if (from !== undefined) {
      if (!isDate(from)) fail("--from must be YYYY-MM-DD.");
      args.from = from;
    }
    if (days !== undefined) args.days = Number(days);
    return { name: "list_upcoming_occasions", args };
  }
  if (command === "preview" || command === "send") {
    const args = {};
    const date = arg("date");
    if (date !== undefined) {
      if (!isDate(date)) fail("--date must be YYYY-MM-DD.");
      args.date = date;
    }
    if (command === "preview") return { name: "preview_occasion_emails", args };
    if (!process.argv.includes("--confirm")) {
      fail("`send` emails real people — run `preview` first, get the user's yes, then add --confirm.");
    }
    const parts = arg("parts");
    if (parts !== undefined) {
      if (!["all", "personal", "announcements"].includes(parts)) fail("--parts must be all, personal or announcements.");
      args.parts = parts;
    }
    args.confirm = true;
    return { name: "send_occasion_emails", args };
  }
  if (command === "connections") return { name: "check_connections", args: {} };
  if (command === "connect-link") {
    const network = arg("network");
    if (network !== "linkedin" && network !== "instagram") fail("--network must be linkedin or instagram.");
    return { name: "get_connect_link", args: { network } };
  }
  fail("command must be occasions, preview, send, connections or connect-link.");
}

(async () => {
  const command = process.argv[2];
  const call = buildCall(command);
  const token = readToken();
  const url = process.env.MAILER_MCP_URL || URL_DEFAULT;

  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: call.name, arguments: call.args } }),
    });
  } catch {
    fail(`could not reach ${url} — start the dev server with \`npm run dev\` first.`);
  }
  if (res.status === 404) fail("MCP endpoint answered 404 — MAILER_MCP_TOKEN / MAILER_MCP_ADMIN_EMAIL are not set on the server.");
  if (res.status === 401) fail("MCP endpoint answered 401 — the token was rejected.");

  const body = await res.json().catch(() => null);
  if (!body) fail(`unexpected reply (HTTP ${res.status}).`);
  if (body.error) fail(body.error.message || "MCP error");
  const result = body.result || {};
  const text = (result.content || []).map((c) => c.text).filter(Boolean).join("\n");
  if (process.argv.includes("--json")) console.log(JSON.stringify(result.structuredContent ?? result, null, 2));
  else console.log(text || JSON.stringify(result, null, 2));
  if (result.isError) process.exit(1);
})();
