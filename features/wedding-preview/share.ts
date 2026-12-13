import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { z } from "zod";

const changesSchema = z.record(z.string().max(32), z.string().max(16000));
const tokenSchema = z.object({ expiresAt: z.number(), slug: z.string(), changes: changesSchema });
const maxTokenLength = 6800;
const maxPayloadLength = 32000;

function signature(payload: string) {
  const key = process.env.WEDDING_PREVIEW_SIGNING_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Wedding preview signing key is missing.");
  return createHmac("sha256", key).update("wedding-preview:").update(payload).digest("base64url");
}

export function createPreviewToken(slug: string, changes: Record<string, string>) {
  const json = JSON.stringify(tokenSchema.parse({ slug, changes, expiresAt: Date.now() + 7 * 86400000 }));
  if (Buffer.byteLength(json) > maxPayloadLength) return null;
  const payload = deflateRawSync(json).toString("base64url");
  const token = `${payload}.${signature(payload)}`;
  return token.length <= maxTokenLength ? token : null;
}

export function readPreviewToken(slug: string, token: string) {
  if (token.length > maxTokenLength || !/^[\w-]+\.[\w-]{43}$/.test(token)) return null;
  const [payload, digest] = token.split(".");
  if (!payload || !digest) return null;
  if (!timingSafeEqual(Buffer.from(signature(payload)), Buffer.from(digest))) return null;
  try {
    const json = inflateRawSync(Buffer.from(payload, "base64url"), { maxOutputLength: maxPayloadLength });
    const parsed = tokenSchema.parse(JSON.parse(json.toString("utf8")));
    return parsed.slug === slug && parsed.expiresAt > Date.now() ? parsed.changes : null;
  } catch {
    return null;
  }
}
