import "server-only";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import https from "node:https";
import type { LookupFunction } from "node:net";

import sharp from "sharp";

import type { MailerContact } from "@/types/mailer";
import { CONTACT_PHOTO_MAX_BYTES, CONTACT_PHOTO_MAX_PICK_BYTES, CONTACT_PHOTO_SIZE, isContactPhotoSourceUrl } from "@/lib/mailer/contact-photo";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MailerError } from "@/features/mailer/repository/types";
import { isPublicAddress } from "@/services/mailer-email-config/network";
import { guard, withMailerData } from "@/services/mailer/live-mailer";
import { contactPhotoPathFor, ownContactPhotoPath, publicContactPhotoUrl, removeContactPhoto } from "@/services/mailer/contact-photo";

/**
 * Live mode: a contact's photo from a link in an imported CSV. The server
 * downloads the picture, turns it into the same square PNG the contact form
 * makes in the browser, and stores it in the company's own folder of the
 * `avatars` bucket. The link is typed by the company, so the download must
 * not be usable to reach our own network: https only, every address the
 * name resolves to must be public, and the connection goes to the checked
 * address (redirects are checked the same way).
 */

const TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 3;

async function publicAddressOf(host: string): Promise<{ address: string; family: number }> {
  let addresses: { address: string; family: number }[];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new MailerError("Couldn't find the website in that photo link.");
  }
  if (addresses.length === 0) throw new MailerError("Couldn't find the website in that photo link.");
  if (addresses.some((a) => !isPublicAddress(a.address))) throw new MailerError("That photo link points to a private network, which isn't allowed.");
  return addresses.find((a) => a.family === 4) ?? addresses[0]!;
}

function get(url: URL, address: { address: string; family: number }): Promise<{ status: number; location: string | null; type: string; body: Buffer }> {
  // Connect to the address that was checked, whatever DNS says a moment later.
  const pinned: LookupFunction = (_host, options, callback) => {
    if (options.all) callback(null, [address]);
    else callback(null, address.address, address.family);
  };
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: pinned, timeout: TIMEOUT_MS, headers: { accept: "image/*", "user-agent": "EveryMoment-Mailer/1.0" } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.resume();
        resolve({ status, location: res.headers.location ?? null, type: "", body: Buffer.alloc(0) });
        return;
      }
      const declared = Number(res.headers["content-length"]);
      if (declared > CONTACT_PHOTO_MAX_PICK_BYTES) {
        res.destroy();
        reject(new MailerError("That photo is over 8MB."));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > CONTACT_PHOTO_MAX_PICK_BYTES) {
          res.destroy();
          reject(new MailerError("That photo is over 8MB."));
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => resolve({ status, location: null, type: String(res.headers["content-type"] ?? ""), body: Buffer.concat(chunks) }));
      res.on("error", () => reject(new MailerError("The photo download stopped part-way — try again.")));
    });
    req.on("timeout", () => req.destroy(new MailerError("The photo link took too long to answer.")));
    req.on("error", (err) => reject(err instanceof MailerError ? err : new MailerError("Couldn't download the photo from that link.")));
  });
}

/** The picture at `link`, following a few redirects, each one checked. */
async function download(link: string): Promise<Buffer> {
  let url = new URL(link);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isContactPhotoSourceUrl(url.href)) throw new MailerError("The photo link must start with https://.");
    const res = await get(url, await publicAddressOf(url.hostname));
    if (res.location) {
      url = new URL(res.location, url);
      continue;
    }
    if (res.status !== 200) throw new MailerError(`The photo link answered with an error (${res.status}).`);
    if (!res.type.toLowerCase().startsWith("image/")) throw new MailerError("That link isn't a picture.");
    return res.body;
  }
  throw new MailerError("The photo link redirects too many times.");
}

/** Any picture → the square PNG the cards show (centre-cropped, like the contact form does). */
async function toSquarePng(input: Buffer): Promise<Buffer> {
  let png: Buffer;
  try {
    png = await sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(CONTACT_PHOTO_SIZE, CONTACT_PHOTO_SIZE, { fit: "cover", position: "centre" })
      .png()
      .toBuffer();
  } catch {
    throw new MailerError("That picture couldn't be read — use a JPG, PNG or WebP.");
  }
  if (png.length > CONTACT_PHOTO_MAX_BYTES) throw new MailerError("That photo is too large.");
  return png;
}

export async function importContactPhotoLive(tenantId: string, contactId: unknown, link: unknown): Promise<MailerContact> {
  if (typeof contactId !== "string" || !contactId) throw new MailerError("That contact no longer exists.");
  if (typeof link !== "string" || !isContactPhotoSourceUrl(link)) throw new MailerError("The photo link must start with https://.");

  const png = await toSquarePng(await download(link.trim()));
  const path = contactPhotoPathFor(tenantId, randomUUID());
  try {
    const { error } = await supabaseAdmin().storage.from("avatars").upload(path, png, { contentType: "image/png", upsert: false });
    if (error) throw error;
  } catch {
    throw new MailerError("Couldn't save the photo — please try again.");
  }
  const photoUrl = publicContactPhotoUrl(path);

  const seen: { previous: string | null } = { previous: null };
  let saved: MailerContact;
  try {
    saved = await guard(() =>
      withMailerData(
        tenantId,
        (data) => {
          const contact = data.contacts.find((c) => c.id === contactId);
          if (!contact) throw new MailerError("That contact no longer exists.");
          seen.previous = contact.photoUrl ?? null;
          Object.assign(contact, { photoUrl, updatedAt: new Date().toISOString() });
          return structuredClone(contact);
        },
        { create: false },
      ),
    );
  } catch (err) {
    await removeContactPhoto(path);
    throw err;
  }
  const oldPath = seen.previous ? ownContactPhotoPath(tenantId, seen.previous) : null;
  if (oldPath && oldPath !== path) await removeContactPhoto(oldPath);
  return saved;
}
