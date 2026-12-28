"use client";

import { cn } from "@/lib/utils";
import {
  CONTACT_PHOTO_ACCEPT,
  CONTACT_PHOTO_MAX_BYTES,
  CONTACT_PHOTO_MAX_PICK_BYTES,
  CONTACT_PHOTO_SIZE,
} from "@/lib/mailer/contact-photo";

/**
 * Contact photo helpers for the browser (lib/mailer/contact-photo.ts has
 * the rules): turn a picked file into the stored square PNG, and show a
 * contact's photo — or their initials when there isn't one.
 */

function pickedType(file: File): string {
  if (file.type) return file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".webp")) return "image/webp";
  return "";
}

/** PNG/JPG/WebP → a centre-cropped CONTACT_PHOTO_SIZE square PNG. Throws a message for the person. */
export async function photoToSquarePng(file: File): Promise<Blob> {
  if (!(CONTACT_PHOTO_ACCEPT as readonly string[]).includes(pickedType(file))) throw new Error("Use a PNG, JPG or WebP photo.");
  if (file.size > CONTACT_PHOTO_MAX_PICK_BYTES) throw new Error("The photo must be 8 MB or smaller.");

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file couldn't be opened as an image."));
      el.src = url;
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) throw new Error("That file couldn't be opened as an image.");
    const side = Math.min(w, h);
    const out = Math.min(CONTACT_PHOTO_SIZE, side);

    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser couldn't prepare the photo — try another browser.");
    ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("The photo couldn't be prepared — try another image.");
    if (png.size > CONTACT_PHOTO_MAX_BYTES) throw new Error("The photo is too large after conversion — try another image.");
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function contactInitials(first: string, last: string, email: string): string {
  const letters = `${first.trim().charAt(0)}${last.trim().charAt(0)}`.toUpperCase();
  return letters || email.charAt(0).toUpperCase() || "?";
}

/** Round avatar: the contact's photo, else initials on `fallbackClassName`'s colours. */
export function ContactAvatar({
  photoUrl,
  firstName,
  lastName,
  email,
  className,
  fallbackClassName,
}: {
  photoUrl?: string | null;
  firstName: string;
  lastName: string;
  email: string;
  className?: string;
  fallbackClassName?: string;
}) {
  if (photoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photoUrl} alt="" aria-hidden="true" className={cn("shrink-0 rounded-full object-cover", className)} />;
  }
  return (
    <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center rounded-full font-semibold", className, fallbackClassName)}>
      {contactInitials(firstName, lastName, email)}
    </span>
  );
}
