import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Encrypts secrets we must store (users' social access tokens) with
 * AES-256-GCM. The key comes from SOCIAL_TOKEN_KEY: any long random string
 * (it's hashed to 32 bytes). Stored format: "v1.<iv>.<tag>.<ciphertext>",
 * each part base64url. Changing the key makes existing tokens unreadable,
 * which simply means users reconnect.
 */

function key(): Buffer {
  const raw = process.env.SOCIAL_TOKEN_KEY?.trim();
  if (!raw || raw.length < 32) {
    throw new Error("SOCIAL_TOKEN_KEY is not set (needs 32+ characters).");
  }
  return createHash("sha256").update(raw).digest();
}

export function tokenCryptoConfigured(): boolean {
  const raw = process.env.SOCIAL_TOKEN_KEY?.trim();
  return Boolean(raw && raw.length >= 32);
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptToken(stored: string): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unrecognised token format.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
