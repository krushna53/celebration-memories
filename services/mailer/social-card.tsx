import "server-only";
import { randomUUID } from "node:crypto";
import { ImageResponse } from "next/og";
import sharp from "sharp";

import type { SocialKind } from "@/lib/mailer/social";
import { joinNames } from "@/lib/mailer/announcements";
import { DEFAULT_PRIMARY_COLOR, DEFAULT_SECONDARY_COLOR, normalizeHex, readableTextOn } from "@/lib/mailer/brand";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { MailerError } from "@/features/mailer/repository/types";

/**
 * The square card image for a social post (1080×1080, what Instagram and
 * LinkedIn both show well): brand colours and logo from Brand Settings,
 * the occasion, and the names. Drawn with next/og (bundled font, no system
 * fonts needed on the server), converted to JPEG with sharp (Instagram only
 * accepts JPEG), and stored in the public `avatars` bucket under
 * mailer-social/<tenantId>/ — Instagram fetches it from that URL when posting.
 */

const BUCKET = "avatars";
const SIZE = 1080;

export interface CardInput {
  kind: SocialKind;
  names: string[];
  years: number[];
  companyName: string;
  brand: { logoUrl: string | null; primaryColor: string; secondaryColor: string } | null;
}

function folderFor(tenantId: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(tenantId)) throw new MailerError("That request isn't valid.");
  return `mailer-social/${tenantId}/`;
}

/** The card as JPEG bytes. */
export async function renderSocialCard(input: CardInput): Promise<Buffer> {
  const primary = normalizeHex(input.brand?.primaryColor ?? "") ?? DEFAULT_PRIMARY_COLOR;
  const secondary = normalizeHex(input.brand?.secondaryColor ?? "") ?? DEFAULT_SECONDARY_COLOR;
  const onPrimary = readableTextOn(primary);
  const logo = input.brand?.logoUrl?.startsWith("https://") ? input.brand.logoUrl : null;
  const names = joinNames(input.names);
  const years = [...new Set(input.years.filter((y) => y > 0))];
  const eyebrow = input.kind === "birthday" ? "HAPPY BIRTHDAY" : "HAPPY WORK ANNIVERSARY";
  const line =
    input.kind === "birthday"
      ? "Wishing you a wonderful year ahead"
      : `${joinNames(years.map(String))} ${years.length === 1 && years[0] === 1 ? "year" : "years"}${input.companyName ? ` with ${input.companyName}` : " with us"}`;
  const nameSize = names.length > 60 ? 56 : names.length > 32 ? 72 : 96;

  const png = await new ImageResponse(
    (
      <div style={{ width: SIZE, height: SIZE, display: "flex", flexDirection: "column", background: secondary, padding: 60 }}>
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: "#ffffff",
            borderRadius: 48,
            padding: 80,
            borderTop: `24px solid ${primary}`,
          }}
        >
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" height={120} style={{ height: 120, marginBottom: 48, objectFit: "contain" }} />
          ) : null}
          <div style={{ display: "flex", fontSize: 34, letterSpacing: 10, color: primary, fontWeight: 700 }}>{eyebrow}</div>
          <div
            style={{
              display: "flex",
              marginTop: 40,
              fontSize: nameSize,
              lineHeight: 1.15,
              color: secondary,
              fontWeight: 700,
              textAlign: "center",
              justifyContent: "center",
            }}
          >
            {names}
          </div>
          <div style={{ display: "flex", marginTop: 40, fontSize: 40, color: "#55556b", textAlign: "center" }}>{line}</div>
          {input.companyName ? (
            <div
              style={{
                display: "flex",
                marginTop: 72,
                padding: "16px 40px",
                borderRadius: 999,
                background: primary,
                color: onPrimary,
                fontSize: 32,
                fontWeight: 700,
              }}
            >
              {`Team ${input.companyName}`}
            </div>
          ) : null}
        </div>
      </div>
    ),
    { width: SIZE, height: SIZE },
  ).arrayBuffer();

  return sharp(Buffer.from(png)).flatten({ background: "#ffffff" }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

/** Draws the card and stores it publicly; returns its URL. */
export async function createSocialCard(tenantId: string, postId: string, input: CardInput): Promise<string> {
  const jpeg = await renderSocialCard(input);
  const path = `${folderFor(tenantId)}${postId}-${randomUUID().slice(0, 8)}.jpg`;
  const storage = supabaseAdmin().storage.from(BUCKET);
  const { error } = await storage.upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  if (error) {
    console.error("[mailer] social card upload failed", { message: error.message });
    throw new MailerError("Couldn't save the card image. Please try again.");
  }
  return storage.getPublicUrl(path).data.publicUrl;
}

/** Best effort: removes an older card for the same post (a leftover file is harmless). */
export async function removeSocialCard(tenantId: string, url: string | null): Promise<void> {
  if (!url) return;
  try {
    const storage = supabaseAdmin().storage.from(BUCKET);
    const prefix = storage.getPublicUrl(folderFor(tenantId)).data.publicUrl;
    if (!url.startsWith(prefix)) return;
    const name = url.slice(prefix.length);
    if (/^[A-Za-z0-9_-]+\.jpg$/.test(name)) await storage.remove([`${folderFor(tenantId)}${name}`]);
  } catch {
    console.warn("[mailer] couldn't remove an old social card");
  }
}
