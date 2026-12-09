import "server-only";

import { createHash, randomInt } from "node:crypto";

import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Claude connector sessions for "everymoment login" (table claude_sessions).
 * A session is identified by the Mcp-Session-Id Claude sends with each
 * request; we only ever store its SHA-256 hash.
 */

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
const CODE_TTL_MS = 10 * 60_000;

export function hashSessionId(sessionId: string): string {
  return createHash("sha256").update(sessionId).digest("hex");
}

/** "ab cd-23 45" → "ABCD2345"; null if it can't be a code. */
export function normalizeLoginCode(raw: string | null | undefined): string | null {
  const code = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length === 8 && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

export function formatLoginCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

function newLoginCode(): string {
  return Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

export interface SessionUser {
  userId: string;
  displayName: string | null;
}

/** The EveryMoment user this Claude session is logged in as, or null. */
export async function getSessionUser(sessionId: string | null): Promise<SessionUser | null> {
  if (!sessionId) return null;
  const db = supabaseAdmin();
  const { data } = await db
    .from("claude_sessions")
    .select("id, user_id, display_name, expires_at")
    .eq("id", hashSessionId(sessionId))
    .maybeSingle<{ id: string; user_id: string | null; display_name: string | null; expires_at: string }>();
  if (!data?.user_id || new Date(data.expires_at).getTime() <= Date.now()) return null;
  await db.from("claude_sessions").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return { userId: data.user_id, displayName: data.display_name };
}

/** Starts a login for this Claude session and returns the code to show (XXXX-XXXX). */
export async function startLogin(sessionId: string): Promise<{ code: string } | { error: string }> {
  const db = supabaseAdmin();
  // Tidy up abandoned logins so the table stays small.
  await db.from("claude_sessions").delete().is("user_id", null).lt("login_code_expires_at", new Date().toISOString());

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = newLoginCode();
    const { error } = await db.from("claude_sessions").upsert(
      {
        id: hashSessionId(sessionId),
        user_id: null,
        display_name: null,
        approved_at: null,
        login_code: code,
        login_code_expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
        expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      },
      { onConflict: "id" },
    );
    if (!error) return { code: formatLoginCode(code) };
    if (!/duplicate key|unique/i.test(error.message)) {
      console.error("claude_sessions start failed:", error.message);
      break;
    }
  }
  return { error: "Couldn't start the login. Please try again." };
}

/** Is this a live, not-yet-approved code? (For the approve page.) */
export async function isPendingCode(code: string): Promise<boolean> {
  const { data } = await supabaseAdmin()
    .from("claude_sessions")
    .select("login_code_expires_at, user_id")
    .eq("login_code", code)
    .maybeSingle<{ login_code_expires_at: string | null; user_id: string | null }>();
  return Boolean(data && !data.user_id && data.login_code_expires_at && new Date(data.login_code_expires_at).getTime() > Date.now());
}

/** Links the Claude session holding `code` to this user. One use only. */
export async function approveLogin(code: string, user: SessionUser): Promise<{ success: true } | { success: false; error: string }> {
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin()
    .from("claude_sessions")
    .update({ user_id: user.userId, display_name: user.displayName, approved_at: now, login_code: null, login_code_expires_at: null, last_used_at: now })
    .eq("login_code", code)
    .is("user_id", null)
    .gt("login_code_expires_at", now)
    .select("id");
  if (error) {
    console.error("claude_sessions approve failed:", error.message);
    return { success: false, error: "Couldn't approve. Please try again." };
  }
  if (!data?.length) return { success: false, error: "This code has expired or was already used. In Claude, type “everymoment login” again." };
  return { success: true };
}

export async function logoutSession(sessionId: string): Promise<void> {
  await supabaseAdmin().from("claude_sessions").delete().eq("id", hashSessionId(sessionId));
}
