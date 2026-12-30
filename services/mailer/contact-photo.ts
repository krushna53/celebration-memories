import "server-only";
import { randomUUID } from "node:crypto";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { CONTACT_PHOTO_MAX_BYTES } from "@/lib/mailer/contact-photo";
import { MailerError } from "@/features/mailer/repository/types";

/**
 * Live-mode contact photos. Like Brand Settings logos (brand-logo.ts) the
 * Mailer data stays in Firestore and only the URL is stored there; the
 * square PNG goes to the public `avatars` Storage bucket, always under
 * mailer-contacts/<tenantId>/.
 */

const BUCKET = "avatars";

function folderFor(tenantId: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(tenantId)) throw new MailerError("That request isn't valid.");
  return `mailer-contacts/${tenantId}/`;
}

function publicUrlOf(path: string): string {
  return supabaseAdmin().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Where a new photo of this company goes (`name` is a fresh UUID). */
export function contactPhotoPathFor(tenantId: string, name: string): string {
  return `${folderFor(tenantId)}${name}.png`;
}

/** The public link of a stored contact photo. */
export const publicContactPhotoUrl = publicUrlOf;

/** A one-time link the browser PUTs the PNG to, plus where it can be loaded from afterwards. */
export async function createContactPhotoUpload(tenantId: string, size: unknown): Promise<{ signedUrl: string; publicUrl: string }> {
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) throw new MailerError("That photo couldn't be read — try another image.");
  if (size > CONTACT_PHOTO_MAX_BYTES) throw new MailerError("That photo is too large — try a smaller image.");
  const path = `${folderFor(tenantId)}${randomUUID()}.png`;
  try {
    const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) throw error ?? new Error("no signed url");
    return { signedUrl: data.signedUrl, publicUrl: publicUrlOf(path) };
  } catch {
    throw new MailerError("Couldn't start the photo upload — please try again.");
  }
}

/** The Storage path of `url` when it's one of this company's own contact photos, else null. */
export function ownContactPhotoPath(tenantId: string, url: string | null | undefined): string | null {
  if (!url) return null;
  const folder = folderFor(tenantId);
  const prefix = publicUrlOf(folder);
  if (!url.startsWith(prefix)) return null;
  const name = url.slice(prefix.length);
  return /^[0-9a-f-]{36}\.png$/.test(name) ? `${folder}${name}` : null;
}

/** Best effort: a leftover file is harmless, so failures are only logged. */
export async function removeContactPhoto(path: string): Promise<void> {
  try {
    await supabaseAdmin().storage.from(BUCKET).remove([path]);
  } catch {
    console.warn("[mailer] couldn't remove an old contact photo");
  }
}
