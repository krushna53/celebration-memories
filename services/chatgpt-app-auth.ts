import "server-only";

import type { VerifyDeps } from "@/features/chatgpt-app/auth";
import { oauthIssuer, trustedClientConfig } from "@/features/chatgpt-app/config";
import { mailerTrustedClientConfig } from "@/features/mailer/mcp-oauth";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Supabase-backed dependencies for the ChatGPT app's token check
 * (features/chatgpt-app/auth.ts) and account lookups. Server-only: uses
 * the service-role client.
 */

const clientCache = new Map<string, { uris: string[] | null; until: number }>();

async function clientRedirectUris(clientId: string): Promise<string[] | null> {
  const cached = clientCache.get(clientId);
  if (cached && cached.until > Date.now()) return cached.uris;
  const { data, error } = await supabaseAdmin().auth.admin.oauth.getClient(clientId);
  // A lookup failure isn't cached, so a brief Auth outage doesn't lock a client out for 10 minutes.
  if (error && error.status !== 404) throw new Error("OAuth client lookup failed.");
  const uris = data?.redirect_uris ?? null;
  if (clientCache.size > 1000) clientCache.clear();
  clientCache.set(clientId, { uris, until: Date.now() + 10 * 60_000 });
  return uris;
}

async function getUser(token: string) {
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null, isAnonymous: Boolean(data.user.is_anonymous) };
}

export function chatgptVerifyDeps(): VerifyDeps {
  return { issuer: oauthIssuer(), getUser, clientRedirectUris, trusted: trustedClientConfig() };
}

/**
 * The account's EveryMoment weddings, by the same rule as the dashboard:
 * events the user owns or is a member of (session organizers excluded).
 * Ids stay server-side; only counts leave this function.
 */
export async function getWeddingAccountSummary(userId: string): Promise<{ weddingCount: number; otherEventCount: number }> {
  const db = supabaseAdmin();
  const [{ data: memberships, error: memberError }, { data: owned, error: ownedError }] = await Promise.all([
    db.from("admin_event_memberships").select("event_id, role").eq("admin_id", userId),
    db.from("events").select("id").eq("owner_user_id", userId),
  ]);
  if (memberError || ownedError) throw new Error("Account lookup failed.");
  const ids = new Set<string>([
    ...((memberships ?? []) as { event_id: string; role: string }[]).filter((m) => m.role !== "session_organizer").map((m) => m.event_id),
    ...((owned ?? []) as { id: string }[]).map((e) => e.id),
  ]);
  if (!ids.size) return { weddingCount: 0, otherEventCount: 0 };
  const { data: events, error } = await db.from("events").select("category").in("id", [...ids]);
  if (error) throw new Error("Account lookup failed.");
  const weddingCount = ((events ?? []) as { category: string }[]).filter((e) => e.category === "wedding").length;
  return { weddingCount, otherEventCount: ids.size - weddingCount };
}

/** The same token check for the Event Mailer's Claude connector (app/api/mcp), trusting only Claude's clients. */
export function mailerVerifyDeps(): VerifyDeps {
  return { issuer: oauthIssuer(), getUser, clientRedirectUris, trusted: mailerTrustedClientConfig() };
}
