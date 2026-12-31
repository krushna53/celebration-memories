/**
 * Event Mailer as a Claude connector (MCP, "Streamable HTTP", JSON responses
 * only, no sessions). app/api/mcp/route.ts checks who is calling and hands
 * each JSON-RPC message here with the data functions for that company.
 *
 * Tools: upcoming birthdays / work anniversaries, the Social posts drafts of
 * a day, preparing a day's drafts, editing a caption, publishing a draft,
 * and the day's birthday / work-anniversary emails (preview, then send —
 * the same run as Automations → Run now, so an email already sent is never
 * sent again). Publishing and sending need confirm: true, which Claude may
 * only send after the user approved it. Only names, occasions, dates,
 * captions and card links leave the server — never email addresses, phone
 * numbers or tokens.
 */

export const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
const SERVER_INFO = { name: "everymoment-mailer", version: "0.4.0" };

export interface McpOccasion {
  date: string;
  occasion: "birthday" | "work_anniversary";
  name: string;
  department: string;
  /** Work anniversaries only. */
  years?: number;
}

export interface McpDraft {
  id: string;
  date: string;
  kind: string;
  people: string[];
  caption: string;
  status: string;
  imageUrl: string;
  posted: Record<string, string>;
  /** Why a network failed on the last try, if it did. */
  errors?: string[];
}

export type McpNetwork = "instagram" | "linkedin";

/** What Automations → Run now would send on a day (names only, no addresses). */
export interface McpEmailPreview {
  date: string;
  workingDay: boolean;
  nextWorkingDay: string | null;
  note: string | null;
  /** Personal emails: greetings to the person, HR reminders. */
  personal: { type: string; count: number; names: string[] }[];
  /** Team announcements to all employees (or a list). */
  announcements: { type: string; celebrating: string[]; recipients: number; alreadySent: number }[];
}

/** One line of what a send did. `recipients` is set for team announcements. */
export interface McpEmailOutcome {
  type: string;
  name: string;
  status: string;
  recipients?: number;
  error?: string;
}

export type McpEmailParts = "all" | "personal" | "announcements";

/** What's connected — names and states only, never a token or password. */
export interface McpConnections {
  social: { network: McpNetwork; configured: boolean; connected: boolean; account: string | null; expiresAt: string | null }[];
  senders: { id: string; label: string; senderName: string; fromEmail: string; isDefault: boolean; status: string; help: string; canSend: boolean }[];
  /** Where senders are added (needs the SMTP / API password, so it's never done through chat). */
  emailSettingsUrl: string;
}

export interface McpSenderCheck {
  steps: { step: string; ok: boolean; message: string }[];
  status: string;
  canSend: boolean;
}

export interface McpDeps {
  /** Today in the Mailer's time zone (YYYY-MM-DD). */
  today: () => string;
  occasions: (from: string, days: number) => Promise<McpOccasion[]>;
  drafts: (date: string) => Promise<McpDraft[]>;
  /** Creates / refreshes the day's drafts (card + caption) — nothing is posted. */
  /** `leftOut`: people celebrating that day who haven't agreed to public posts. */
  prepare: (date: string) => Promise<{ drafts: McpDraft[]; leftOut: string[] }>;
  updateCaption: (id: string, caption: string) => Promise<McpDraft>;
  publish: (id: string, networks: McpNetwork[]) => Promise<McpDraft>;
  previewEmails: (date: string) => Promise<McpEmailPreview>;
  /** Sends what's due on `date` and hasn't been sent yet. */
  sendEmails: (date: string, parts: McpEmailParts) => Promise<McpEmailOutcome[]>;
  connections: () => Promise<McpConnections>;
  /** A link the admin opens in their browser to approve LinkedIn / Instagram themselves. */
  connectLink: (network: McpNetwork) => Promise<string>;
  /** Connection test → test email to `recipient` → domain check, for one sender. */
  verifySender: (senderId: string, recipient: string) => Promise<McpSenderCheck>;
}

/** A problem to show the user (bad id, not connected, already posted…), not a server fault. */
export class McpToolError extends Error {}

const POST_ID = /^(birthday|anniversary)_\d{4}-\d{2}-\d{2}$/;
const MAX_CAPTION = 2200;

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export interface JsonRpcMessage {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}
export type JsonRpcReply = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

/**
 * Claude's directory reads the title from `annotations`. `destructiveHint` is true for what can't be taken back
 * (a public post, sent emails) or overwrites text, so Claude always asks before running it.
 */
export const MCP_TOOLS = [
  {
    name: "list_upcoming_occasions",
    title: "Upcoming birthdays & work anniversaries",
    description:
      "Lists colleagues' upcoming birthdays and work anniversaries from the Event Mailer contacts, sorted by date. Returns name, occasion, date, department and (for anniversaries) years. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "First day, YYYY-MM-DD. Default: today (India time)." },
        days: { type: "integer", minimum: 0, maximum: 366, description: "How many days after `from` to include (inclusive). Default 30." },
      },
      additionalProperties: false,
    },
    annotations: { title: "Upcoming birthdays & work anniversaries", readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "list_social_drafts",
    title: "Social post drafts for a day",
    description:
      "Shows the LinkedIn/Instagram birthday and work-anniversary posts already prepared in Event Mailer → Social posts for one day: people, caption, card image and whether it was posted. Read-only — if a day has none yet, use prepare_social_posts to create them.",
    inputSchema: {
      type: "object",
      properties: { date: { type: "string", description: "Day, YYYY-MM-DD. Default: today (India time)." } },
      additionalProperties: false,
    },
    annotations: { title: "Social post drafts for a day", readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "prepare_social_posts",
    title: "Prepare a day's social posts",
    description:
      "Creates (or refreshes) the birthday / work-anniversary post drafts for one day — a card image and a caption from the company's caption templates — exactly like opening that day in Event Mailer → Social posts. Only people who agreed to public posts are included; the others are listed as left out. Nothing is posted. Returns the drafts with their ids.",
    inputSchema: {
      type: "object",
      properties: { date: { type: "string", description: "Day, YYYY-MM-DD. Default: today (India time)." } },
      additionalProperties: false,
    },
    annotations: { title: "Prepare a day's social posts", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "update_social_caption",
    title: "Edit a draft's caption",
    description: "Replaces the caption of an unposted draft (max 2,200 characters, Instagram's limit). Nothing is posted.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: 'Draft id, e.g. "birthday_2026-12-03".' },
        caption: { type: "string", description: "The full new caption." },
      },
      required: ["id", "caption"],
      additionalProperties: false,
    },
    annotations: { title: "Edit a draft's caption", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "publish_social_post",
    title: "Publish a draft to Instagram / LinkedIn",
    description:
      "Publishes a draft PUBLICLY to the company's connected Instagram (and/or LinkedIn). Before calling it, show the user the people, caption and card link and get an explicit yes for this exact post; only then pass confirm: true. A network that already has this post is skipped.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: 'Draft id, e.g. "birthday_2026-12-03".' },
        networks: { type: "array", items: { type: "string", enum: ["instagram", "linkedin"] }, description: 'Default ["instagram"].' },
        confirm: { type: "boolean", description: "true only after the user approved this exact post." },
      },
      required: ["id", "confirm"],
      additionalProperties: false,
    },
    annotations: { title: "Publish a draft to Instagram / LinkedIn", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "preview_occasion_emails",
    title: "Preview a day's birthday / anniversary emails",
    description:
      "Shows which birthday and work-anniversary emails are due on one day, exactly like Event Mailer → Automations → Run now → Preview: personal greetings (and HR reminders) with names, and team announcements with how many people would get them and how many already have. Nothing is sent. Read-only.",
    inputSchema: {
      type: "object",
      properties: { date: { type: "string", description: "Day, YYYY-MM-DD. Default: today (India time)." } },
      additionalProperties: false,
    },
    annotations: { title: "Preview a day's birthday / anniversary emails", readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "send_occasion_emails",
    title: "Send a day's birthday / anniversary emails",
    description:
      "Sends the birthday and work-anniversary emails due on one day (today or earlier) through the company's Email Settings — the same as Automations → Run now. Emails already sent are skipped, so it never sends twice. Before calling it, run preview_occasion_emails, show the user who will be emailed, and get an explicit yes; only then pass confirm: true.",
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string", description: "Day, YYYY-MM-DD, not in the future. Default: today (India time)." },
        parts: {
          type: "string",
          enum: ["all", "personal", "announcements"],
          description: 'Which emails: "personal" (to the person / HR), "announcements" (to the team) or "all" (default).',
        },
        confirm: { type: "boolean", description: "true only after the user approved sending these emails." },
      },
      required: ["confirm"],
      additionalProperties: false,
    },
    annotations: { title: "Send a day's birthday / anniversary emails", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "check_connections",
    title: "Check LinkedIn, Instagram and email sender",
    description:
      "Shows whether LinkedIn and Instagram are connected (account name, when the login expires) and each email sender's state (verified or what's missing). Never returns tokens or passwords. Read-only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "Check LinkedIn, Instagram and email sender", readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_connect_link",
    title: "Link to connect LinkedIn or Instagram",
    description:
      "Returns a link the user opens in their browser (signed in to EveryMoment as this Mailer's admin) to connect LinkedIn or Instagram. They log in to LinkedIn / Instagram and click Allow themselves — Claude never sees their password. Afterwards run check_connections. Read-only: nothing changes until the user approves in the browser.",
    inputSchema: {
      type: "object",
      properties: { network: { type: "string", enum: ["linkedin", "instagram"] } },
      required: ["network"],
      additionalProperties: false,
    },
    annotations: { title: "Link to connect LinkedIn or Instagram", readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "verify_email_sender",
    title: "Verify an email sender",
    description:
      "Verifies one sender from check_connections: tests the login to its mail server, sends one test email to test_recipient, then checks the domain's SPF/DKIM/DMARC. A sender can send birthday emails once the test email is accepted. Ask the user which address should get the test email and get their yes before passing confirm: true. Adding a sender needs its SMTP / API password, so that's done on the Email Settings page, not here.",
    inputSchema: {
      type: "object",
      properties: {
        sender_id: { type: "string", description: "The sender's id from check_connections." },
        test_recipient: { type: "string", description: "Email address that gets the test email." },
        confirm: { type: "boolean", description: "true only after the user agreed to send the test email." },
      },
      required: ["sender_id", "test_recipient", "confirm"],
      additionalProperties: false,
    },
    annotations: { title: "Verify an email sender", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  },
] as const;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

class ToolInputError extends Error {}

function dateArg(args: Record<string, unknown>, key: string, fallback: string): string {
  const v = args[key];
  if (v === undefined || v === null || v === "") return fallback;
  if (typeof v !== "string" || !validDate(v)) throw new ToolInputError(`"${key}" must be a date like 2026-12-03.`);
  return v;
}

function textResult(text: string, structured?: Record<string, unknown>, isError = false) {
  return { content: [{ type: "text", text }], ...(structured ? { structuredContent: structured } : {}), ...(isError ? { isError: true } : {}) };
}

function draftText(d: McpDraft): string {
  const posted = Object.entries(d.posted);
  return [
    `[${d.id}] ${d.kind} · ${d.status} · ${d.people.join(", ")}`,
    d.imageUrl ? `Card: ${d.imageUrl}` : "",
    d.caption,
    posted.length ? `Posted: ${posted.map(([k, v]) => `${k} ${v}`).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function idArg(args: Record<string, unknown>): string {
  const id = typeof args.id === "string" ? args.id.trim() : "";
  if (!POST_ID.test(id)) throw new ToolInputError('"id" must be a draft id like "birthday_2026-12-03" (see list_social_drafts).');
  return id;
}

function previewText(p: McpEmailPreview): string {
  const lines = [`Emails due on ${p.date} (nothing sent yet):`];
  if (p.personal.length) {
    lines.push("", "Personal emails:");
    for (const x of p.personal) lines.push(`- ${x.type}: ${x.count} (${x.names.join(", ")})`);
  }
  if (p.announcements.length) {
    lines.push("", "Team announcements:");
    for (const a of p.announcements) {
      lines.push(`- ${a.type} for ${a.celebrating.join(", ")}: ${a.recipients} recipient(s)${a.alreadySent ? `, ${a.alreadySent} already sent` : ""}`);
    }
  }
  if (!p.personal.length && !p.announcements.length) lines.push("", "Nothing is due — no birthday or work anniversary emails for this day.");
  if (!p.workingDay) lines.push("", `Not a working day${p.nextWorkingDay ? `; announcements move to ${p.nextWorkingDay}` : ""}.`);
  if (p.note) lines.push("", p.note);
  return lines.join("\n");
}

const NETWORK_NAME: Record<McpNetwork, string> = { linkedin: "LinkedIn", instagram: "Instagram" };
const SENDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function connectionsText(c: McpConnections): string {
  const social = c.social.map((s) => {
    const name = NETWORK_NAME[s.network];
    if (s.connected) return `- ${name}: connected${s.account ? ` as ${s.account}` : ""}${s.expiresAt ? ` (login expires ${s.expiresAt.slice(0, 10)})` : ""}`;
    if (!s.configured) return `- ${name}: not set up — add the app keys in Event Mailer → ${name} Settings first.`;
    return `- ${name}: not connected — use get_connect_link.`;
  });
  const senders = c.senders.length
    ? c.senders.map((s) => `- ${s.senderName} <${s.fromEmail}>${s.isDefault ? " (default)" : ""} · ${s.status}${s.canSend ? "" : ` — ${s.help}`} · id ${s.id}`)
    : [`- No email sender yet. Add one at ${c.emailSettingsUrl} (it needs the mail server password, so it isn't done through chat).`];
  return ["Social accounts:", ...social, "", "Email senders:", ...senders].join("\n");
}

function outcomeLine(o: McpEmailOutcome): string {
  const who = o.recipients !== undefined ? `${o.name} → ${o.recipients} recipient(s)` : o.name;
  return `- ${o.type} · ${who} · ${o.status}${o.error ? ` (${o.error})` : ""}`;
}

async function callTool(name: unknown, rawArgs: unknown, deps: McpDeps) {
  const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
  try {
    if (name === "list_upcoming_occasions") {
      const from = dateArg(args, "from", deps.today());
      const rawDays = args.days ?? 30;
      if (typeof rawDays !== "number" || !Number.isInteger(rawDays) || rawDays < 0 || rawDays > 366) {
        throw new ToolInputError('"days" must be a whole number from 0 to 366.');
      }
      const occasions = await deps.occasions(from, rawDays);
      const lines = occasions.map(
        (o) => `${o.date} · ${o.occasion === "birthday" ? "Birthday" : `Work anniversary (${o.years} yr)`} · ${o.name}${o.department ? ` (${o.department})` : ""}`,
      );
      const head = `${occasions.length} occasion(s) from ${from} for ${rawDays} day(s).`;
      return textResult([head, ...lines].join("\n"), { from, days: rawDays, occasions: occasions as unknown as Json });
    }
    if (name === "list_social_drafts") {
      const date = dateArg(args, "date", deps.today());
      const drafts = await deps.drafts(date);
      const text = drafts.length
        ? drafts.map(draftText).join("\n\n")
        : `No drafts for ${date}. Use prepare_social_posts to create them (only days with a birthday or work anniversary get one).`;
      return textResult(text, { date, drafts: drafts as unknown as Json });
    }
    if (name === "prepare_social_posts") {
      const date = dateArg(args, "date", deps.today());
      const { drafts, leftOut } = await deps.prepare(date);
      const note = leftOut.length ? `\n\nLeft out because there's no record that they agreed to public posts: ${leftOut.join(", ")}. The admin can record it in Event Mailer → Data & privacy. Don't add their names to a caption.` : "";
      const text = drafts.length
        ? `Drafts for ${date} (nothing posted):\n\n${drafts.map(draftText).join("\n\n")}`
        : leftOut.length
          ? `There's nothing to post for ${date}.`
          : `Nobody has a birthday or work anniversary on ${date}, so there's nothing to post.`;
      return textResult(text + note, { date, drafts: drafts as unknown as Json, leftOut });
    }
    if (name === "update_social_caption") {
      const id = idArg(args);
      const caption = typeof args.caption === "string" ? args.caption.replace(/\r\n/g, "\n").trim() : "";
      if (!caption) throw new ToolInputError('"caption" can\'t be empty.');
      if (caption.length > MAX_CAPTION) throw new ToolInputError(`Keep the caption under ${MAX_CAPTION} characters (Instagram's limit).`);
      const draft = await deps.updateCaption(id, caption);
      return textResult(`Caption saved (not posted):\n\n${draftText(draft)}`, { draft: draft as unknown as Json });
    }
    if (name === "publish_social_post") {
      const id = idArg(args);
      if (args.confirm !== true) {
        throw new ToolInputError("Not posted. Show the user the people, caption and card first, and call again with confirm: true only after they say yes.");
      }
      const raw = args.networks === undefined ? ["instagram"] : args.networks;
      if (!Array.isArray(raw) || raw.length === 0 || !raw.every((n) => n === "instagram" || n === "linkedin")) {
        throw new ToolInputError('"networks" must be ["instagram"], ["linkedin"] or both.');
      }
      const networks = [...new Set(raw as McpNetwork[])];
      const draft = await deps.publish(id, networks);
      const failed = networks.filter((n) => !draft.posted[n]);
      const text = failed.length
        ? `Not posted to ${failed.join(", ")}${draft.errors?.length ? `: ${draft.errors.join("; ")}` : "."}\n\n${draftText(draft)}`
        : `Posted ✅\n\n${draftText(draft)}`;
      return textResult(text, { draft: draft as unknown as Json }, failed.length > 0);
    }
    if (name === "check_connections") {
      const c = await deps.connections();
      return textResult(connectionsText(c), { connections: c as unknown as Json });
    }
    if (name === "get_connect_link") {
      const network = args.network;
      if (network !== "linkedin" && network !== "instagram") throw new ToolInputError('"network" must be "linkedin" or "instagram".');
      const url = await deps.connectLink(network);
      const text = [
        `Open this link to connect ${NETWORK_NAME[network]}:`,
        url,
        "",
        `1. Open it in a browser where you're signed in to EveryMoment as this Mailer's admin (it asks you to sign in otherwise).`,
        `2. Log in to ${NETWORK_NAME[network]} there and click Allow — your password stays with ${NETWORK_NAME[network]}.`,
        "3. You come back to the Mailer's Social posts page. Then ask me to check the connections.",
      ].join("\n");
      return textResult(text, { network, url });
    }
    if (name === "verify_email_sender") {
      const senderId = typeof args.sender_id === "string" ? args.sender_id.trim() : "";
      if (!SENDER_ID.test(senderId)) throw new ToolInputError('"sender_id" must be a sender id from check_connections.');
      const recipient = typeof args.test_recipient === "string" ? args.test_recipient.trim() : "";
      if (!EMAIL.test(recipient) || recipient.length > 254) throw new ToolInputError('"test_recipient" must be an email address.');
      if (args.confirm !== true) {
        throw new ToolInputError("Not checked. Tell the user a test email will go to that address, and call again with confirm: true only after they say yes.");
      }
      const r = await deps.verifySender(senderId, recipient);
      const lines = r.steps.map((s) => `- ${s.ok ? "✅" : "❌"} ${s.step}: ${s.message}`);
      const head = r.canSend ? `Sender can send emails now (${r.status}).` : `Sender can't send yet (${r.status}).`;
      return textResult([head, ...lines].join("\n"), { check: r as unknown as Json }, !r.canSend);
    }
    if (name === "preview_occasion_emails") {
      const date = dateArg(args, "date", deps.today());
      const preview = await deps.previewEmails(date);
      return textResult(previewText(preview), { preview: preview as unknown as Json });
    }
    if (name === "send_occasion_emails") {
      const today = deps.today();
      const date = dateArg(args, "date", today);
      if (date > today) throw new ToolInputError("Emails can't be sent ahead of the day — pick today or an earlier day.");
      const parts = args.parts ?? "all";
      if (parts !== "all" && parts !== "personal" && parts !== "announcements") {
        throw new ToolInputError('"parts" must be "all", "personal" or "announcements".');
      }
      if (args.confirm !== true) {
        throw new ToolInputError("Not sent. Run preview_occasion_emails, show the user who will be emailed, and call again with confirm: true only after they say yes.");
      }
      const outcomes = await deps.sendEmails(date, parts);
      if (!outcomes.length) {
        return textResult(`Nothing sent for ${date} — nothing was due, or everything due was already sent.`, { date, outcomes: [] });
      }
      const failed = outcomes.filter((o) => o.status === "failed");
      const head = failed.length ? `${failed.length} of ${outcomes.length} failed for ${date}:` : `Sent ✅ for ${date}:`;
      return textResult([head, ...outcomes.map(outcomeLine)].join("\n"), { date, outcomes: outcomes as unknown as Json }, failed.length > 0);
    }
    return null;
  } catch (err) {
    if (err instanceof ToolInputError || err instanceof McpToolError) return textResult(err.message, undefined, true);
    throw err;
  }
}

function reply(id: JsonRpcMessage["id"], body: { result: unknown } | { error: { code: number; message: string } }): JsonRpcReply {
  const safeId = typeof id === "string" || typeof id === "number" ? id : null;
  return { jsonrpc: "2.0", id: safeId, ...body };
}

/** One JSON-RPC message in, its reply out (null for notifications). */
export async function handleMcpMessage(msg: JsonRpcMessage, deps: McpDeps): Promise<JsonRpcReply | null> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return reply(msg?.id, { error: { code: -32600, message: "Invalid request" } });
  }
  const isNotification = msg.id === undefined;
  const params = msg.params && typeof msg.params === "object" ? (msg.params as Record<string, unknown>) : {};

  switch (msg.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0];
      return reply(msg.id, {
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions:
            "EveryMoment Event Mailer for one company: upcoming birthdays/work anniversaries, birthday/work-anniversary social posts, the day's birthday/anniversary emails, and setting up LinkedIn/Instagram and the email sender (check_connections, get_connect_link, verify_email_sender). Posts are public — always show the draft (people, caption, card) and get the user's explicit yes before publish_social_post with confirm: true. Emails: run preview_occasion_emails, show who will be emailed, and get an explicit yes before send_occasion_emails with confirm: true. Dates are India time (YYYY-MM-DD).",
        },
      });
    }
    case "ping":
      return isNotification ? null : reply(msg.id, { result: {} });
    case "tools/list":
      return reply(msg.id, { result: { tools: MCP_TOOLS } });
    case "tools/call": {
      const result = await callTool(params.name, params.arguments, deps);
      if (!result) return reply(msg.id, { error: { code: -32602, message: `Unknown tool: ${String(params.name)}` } });
      return reply(msg.id, { result });
    }
    default:
      if (isNotification) return null;
      return reply(msg.id, { error: { code: -32601, message: `Method not found: ${msg.method}` } });
  }
}
