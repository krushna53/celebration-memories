import "server-only";

import { firestore } from "@/lib/firebase-admin";
import { decryptToken, encryptToken } from "@/lib/token-crypto";

/**
 * Each signed-in user's own connected social accounts, stored in Firebase
 * (Firestore collection `social_connections`, one document per user and
 * provider: `<userId>__linkedin`, `<userId>__instagram`). Tokens are encrypted (lib/token-crypto.ts)
 * and only decrypted here, server-side, right before posting.
 */

export type SocialProvider = "linkedin" | "instagram";

/** What the UI may see: never the token. */
export interface SocialConnectionSummary {
  provider: SocialProvider;
  displayName: string | null;
  expiresAt: string | null;
  expired: boolean;
}

interface Doc {
  userId: string;
  provider: SocialProvider;
  memberId: string;
  displayName: string | null;
  accessTokenEnc: string;
  scopes: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const COLLECTION = "social_connections";
const docRef = (userId: string, provider: SocialProvider) => firestore().collection(COLLECTION).doc(`${userId}__${provider}`);

function isExpired(expiresAt: string | null): boolean {
  // Treat tokens as expired a few minutes early so a post never races the expiry.
  return Boolean(expiresAt && new Date(expiresAt).getTime() - 5 * 60_000 <= Date.now());
}

async function read(userId: string, provider: SocialProvider): Promise<Doc | null | "error"> {
  try {
    const snap = await docRef(userId, provider).get();
    return snap.exists ? (snap.data() as Doc) : null;
  } catch (err) {
    console.error("social_connections read failed:", err instanceof Error ? err.message : err);
    return "error";
  }
}

export async function getSocialConnection(userId: string, provider: SocialProvider): Promise<SocialConnectionSummary | null> {
  const doc = await read(userId, provider);
  if (!doc || doc === "error") return null;
  return { provider, displayName: doc.displayName, expiresAt: doc.expiresAt, expired: isExpired(doc.expiresAt) };
}

/** The decrypted token + member id, for posting. */
export async function getSocialCredentials(
  userId: string,
  provider: SocialProvider,
): Promise<{ token: string; memberId: string; updatedAt: string; expiresAt: string | null } | { error: string }> {
  const doc = await read(userId, provider);
  if (doc === "error") return { error: `Couldn't read your ${provider === "instagram" ? "Instagram" : "LinkedIn"} connection. Please try again.` };
  const name = provider === "instagram" ? "Instagram" : "LinkedIn";
  if (!doc) return { error: `Connect your ${name} account first.` };
  if (isExpired(doc.expiresAt)) return { error: `Your ${name} connection has expired. Please reconnect ${name}.` };
  try {
    return { token: decryptToken(doc.accessTokenEnc), memberId: doc.memberId, updatedAt: doc.updatedAt, expiresAt: doc.expiresAt };
  } catch {
    return { error: `Your ${name} connection needs to be renewed. Please reconnect ${name}.` };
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
  const now = new Date().toISOString();
  try {
    const existing = await read(input.userId, input.provider);
    const doc: Doc = {
      userId: input.userId,
      provider: input.provider,
      memberId: input.memberId,
      displayName: input.displayName,
      accessTokenEnc: encryptToken(input.accessToken),
      scopes: input.scopes,
      expiresAt: input.expiresInSeconds ? new Date(Date.now() + input.expiresInSeconds * 1000).toISOString() : null,
      createdAt: existing && existing !== "error" ? existing.createdAt : now,
      updatedAt: now,
    };
    await docRef(input.userId, input.provider).set(doc);
    return { success: true };
  } catch (err) {
    console.error("social_connections save failed:", err instanceof Error ? err.message : err);
    return { success: false, error: "Couldn't save your LinkedIn connection." };
  }
}

export async function deleteSocialConnection(userId: string, provider: SocialProvider): Promise<boolean> {
  try {
    await docRef(userId, provider).delete();
    return true;
  } catch (err) {
    console.error("social_connections delete failed:", err instanceof Error ? err.message : err);
    return false;
  }
}
