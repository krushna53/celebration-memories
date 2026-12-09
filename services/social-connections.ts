import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/token-crypto";

/**
 * Each signed-in user's own connected social accounts (table
 * social_connections). Tokens are encrypted at rest and only decrypted
 * here, server-side, right before posting.
 */

export type SocialProvider = "linkedin";

/** What the UI may see: never the token. */
export interface SocialConnectionSummary {
  provider: SocialProvider;
  displayName: string | null;
  expiresAt: string | null;
  expired: boolean;
}

interface Row {
  provider: SocialProvider;
  provider_member_id: string;
  display_name: string | null;
  access_token_enc: string;
  expires_at: string | null;
}

function isExpired(expiresAt: string | null): boolean {
  // Treat tokens as expired a few minutes early so a post never races the expiry.
  return Boolean(expiresAt && new Date(expiresAt).getTime() - 5 * 60_000 <= Date.now());
}

export async function getSocialConnection(userId: string, provider: SocialProvider): Promise<SocialConnectionSummary | null> {
  const { data, error } = await supabaseAdmin()
    .from("social_connections")
    .select("provider, display_name, expires_at")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle<Pick<Row, "provider" | "display_name" | "expires_at">>();
  if (error) {
    console.error("social_connections read failed:", error.message);
    return null;
  }
  if (!data) return null;
  return { provider: data.provider, displayName: data.display_name, expiresAt: data.expires_at, expired: isExpired(data.expires_at) };
}

/** The decrypted token + member id, for posting. Null when not connected, expired or unreadable. */
export async function getSocialCredentials(
  userId: string,
  provider: SocialProvider,
): Promise<{ token: string; memberId: string } | { error: string }> {
  const { data, error } = await supabaseAdmin()
    .from("social_connections")
    .select("provider, provider_member_id, display_name, access_token_enc, expires_at")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle<Row>();
  if (error) return { error: "Couldn't read your LinkedIn connection. Please try again." };
  if (!data) return { error: "Connect your LinkedIn account first." };
  if (isExpired(data.expires_at)) return { error: "Your LinkedIn connection has expired. Please reconnect LinkedIn." };
  try {
    return { token: decryptToken(data.access_token_enc), memberId: data.provider_member_id };
  } catch {
    return { error: "Your LinkedIn connection needs to be renewed. Please reconnect LinkedIn." };
  }
}

export async function saveSocialConnection(input: {
  userId: string;
  provider: SocialProvider;
  memberId: string;
  displayName: string | null;
  accessToken: string;
  scopes: string | null;
  expiresInSeconds: number | null;
}): Promise<{ success: true } | { success: false; error: string }> {
  const { error } = await supabaseAdmin()
    .from("social_connections")
    .upsert(
      {
        user_id: input.userId,
        provider: input.provider,
        provider_member_id: input.memberId,
        display_name: input.displayName,
        access_token_enc: encryptToken(input.accessToken),
        scopes: input.scopes,
        expires_at: input.expiresInSeconds ? new Date(Date.now() + input.expiresInSeconds * 1000).toISOString() : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,provider" },
    );
  if (error) {
    console.error("social_connections save failed:", error.message);
    return { success: false, error: "Couldn't save your LinkedIn connection." };
  }
  return { success: true };
}

export async function deleteSocialConnection(userId: string, provider: SocialProvider): Promise<boolean> {
  const { error } = await supabaseAdmin().from("social_connections").delete().eq("user_id", userId).eq("provider", provider);
  if (error) console.error("social_connections delete failed:", error.message);
  return !error;
}
