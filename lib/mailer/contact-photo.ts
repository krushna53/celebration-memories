/**
 * Contact photos for the Mailer (shown on the dashboard's Upcoming
 * Celebrations cards instead of initials). Same model as the Brand
 * Settings logo (lib/mailer/brand.ts): the browser crops the picked image
 * to a small square PNG, then mock mode keeps it inline in LocalStorage and
 * live mode stores it in the public `avatars` bucket
 * (services/mailer/contact-photo.ts). Pure rules, shared by both modes.
 */

export const CONTACT_PHOTO_ACCEPT = ["image/png", "image/jpeg", "image/webp"] as const;
export const CONTACT_PHOTO_ACCEPT_ATTR = ".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp";
/** What the person may pick (before it's shrunk). */
export const CONTACT_PHOTO_MAX_PICK_BYTES = 8 * 1024 * 1024;
/** The stored square PNG is this many pixels a side (cards show it at 64px). */
export const CONTACT_PHOTO_SIZE = 192;
/** The converted PNG is never bigger than this. */
export const CONTACT_PHOTO_MAX_BYTES = 512 * 1024;
/** Mock mode keeps photos inline in LocalStorage — this keeps one from crowding out the rest. */
export const INLINE_CONTACT_PHOTO_MAX_CHARS = 200_000;

const INLINE_PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

export function isInlineContactPhoto(url: string): boolean {
  return INLINE_PNG_RE.test(url);
}

function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/** A link a CSV import may download a contact's photo from: https, no login in it, a sane length. */
export function isContactPhotoSourceUrl(value: string): boolean {
  if (value.length > 2048) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export type ContactPhotoCheck = { ok: true; value: string | null } | { ok: false; error: string };

/**
 * Validates a contact's photoUrl: null/"" clears it, otherwise it must be
 * the inline PNG the form made or an https URL. Live mode additionally
 * checks the URL is this company's own upload.
 */
export function cleanContactPhotoUrl(value: unknown): ContactPhotoCheck {
  if (value === null || value === undefined || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: "That photo couldn't be saved — upload it again." };
  const url = value.trim();
  if (url.startsWith("data:")) {
    if (!isInlineContactPhoto(url)) return { ok: false, error: "That photo couldn't be saved — upload it again." };
    if (url.length > INLINE_CONTACT_PHOTO_MAX_CHARS) return { ok: false, error: "That photo is too large to keep in this browser — try a smaller image." };
    return { ok: true, value: url };
  }
  if (!isHttpsUrl(url)) return { ok: false, error: "That photo couldn't be saved — upload it again." };
  return { ok: true, value: url };
}
