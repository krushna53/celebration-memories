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
 * The card images for a social post, in brand colours and logo from Brand
 * Settings. Three designs:
 *
 *   square     1080×1080  the Social posts page (and the fallback for both networks)
 *   linkedin   1200×627   wide, LinkedIn's link/image size — fills the feed width
 *   instagram  1080×1350  tall 4:5, the largest Instagram feed post
 *
 * Drawn with next/og (bundled font, no system fonts needed on the server),
 * converted to JPEG with sharp (Instagram only accepts JPEG), and stored in
 * the public `avatars` bucket under mailer-social/<tenantId>/ — Instagram
 * fetches it from that URL when posting.
 */

const BUCKET = "avatars";

export type CardFormat = "square" | "linkedin" | "instagram";

export const CARD_SIZES: Record<CardFormat, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  linkedin: { width: 1200, height: 627 },
  instagram: { width: 1080, height: 1350 },
};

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

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0]}${parts[parts.length - 1]![0]}` : (parts[0]?.slice(0, 2) ?? "");
  return letters.toUpperCase();
}

/** Everything the three designs share. */
function cardText(input: CardInput) {
  const primary = normalizeHex(input.brand?.primaryColor ?? "") ?? DEFAULT_PRIMARY_COLOR;
  const secondary = normalizeHex(input.brand?.secondaryColor ?? "") ?? DEFAULT_SECONDARY_COLOR;
  const years = [...new Set(input.years.filter((y) => y > 0))];
  const yearsText = `${joinNames(years.map(String))} ${years.length === 1 && years[0] === 1 ? "year" : "years"}`;
  return {
    primary,
    secondary,
    onPrimary: readableTextOn(primary),
    onSecondary: readableTextOn(secondary),
    logo: input.brand?.logoUrl?.startsWith("https://") ? input.brand.logoUrl : null,
    names: joinNames(input.names),
    years,
    yearsText,
    birthday: input.kind === "birthday",
    eyebrow: input.kind === "birthday" ? "HAPPY BIRTHDAY" : "HAPPY WORK ANNIVERSARY",
    title: input.kind === "birthday" ? "Happy Birthday!" : "Happy Work Anniversary!",
    line:
      input.kind === "birthday"
        ? "Wishing you a wonderful year ahead"
        : `${yearsText}${input.companyName ? ` with ${input.companyName}` : " with us"}`,
    /** The badge: years for one anniversary length, else the person's initials (or a count). */
    badge:
      input.kind === "anniversary" && years.length === 1
        ? String(years[0])
        : input.names.length === 1
          ? initialsOf(input.names[0] ?? "")
          : `${input.names.length}`,
    badgeLabel: input.kind === "anniversary" && years.length === 1 ? (years[0] === 1 ? "YEAR" : "YEARS") : input.names.length > 1 ? "OF US" : "",
  };
}

function squareCard(input: CardInput) {
  const t = cardText(input);
  const nameSize = t.names.length > 60 ? 56 : t.names.length > 32 ? 72 : 96;
  return (
    <div style={{ width: 1080, height: 1080, display: "flex", flexDirection: "column", background: t.secondary, padding: 60 }}>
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
          borderTop: `24px solid ${t.primary}`,
        }}
      >
        {t.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.logo} alt="" height={120} style={{ height: 120, marginBottom: 48, objectFit: "contain" }} />
        ) : null}
        <div style={{ display: "flex", fontSize: 34, letterSpacing: 10, color: t.primary, fontWeight: 700 }}>{t.eyebrow}</div>
        <div
          style={{
            display: "flex",
            marginTop: 40,
            fontSize: nameSize,
            lineHeight: 1.15,
            color: t.secondary,
            fontWeight: 700,
            textAlign: "center",
            justifyContent: "center",
          }}
        >
          {t.names}
        </div>
        <div style={{ display: "flex", marginTop: 40, fontSize: 40, color: "#55556b", textAlign: "center" }}>{t.line}</div>
        {input.companyName ? (
          <div
            style={{
              display: "flex",
              marginTop: 72,
              padding: "16px 40px",
              borderRadius: 999,
              background: t.primary,
              color: t.onPrimary,
              fontSize: 32,
              fontWeight: 700,
            }}
          >
            {`Team ${input.companyName}`}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** LinkedIn, 1200×627: a wide, calm, professional banner — text on the left, a big badge on the right. */
function linkedinCard(input: CardInput) {
  const t = cardText(input);
  const nameSize = t.names.length > 50 ? 40 : t.names.length > 28 ? 52 : 68;
  return (
    <div style={{ width: 1200, height: 627, display: "flex", background: "#ffffff" }}>
      <div style={{ width: 16, height: 627, display: "flex", background: t.primary }} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "56px 64px", background: t.secondary }}>
        {t.logo ? (
          <div style={{ display: "flex", marginBottom: 36 }}>
            <div style={{ display: "flex", background: "#ffffff", borderRadius: 16, padding: "12px 20px" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={t.logo} alt="" height={56} style={{ height: 56, objectFit: "contain" }} />
            </div>
          </div>
        ) : null}
        <div style={{ display: "flex", fontSize: 24, letterSpacing: 6, color: t.primary, fontWeight: 700 }}>{t.eyebrow}</div>
        <div style={{ display: "flex", marginTop: 20, fontSize: nameSize, lineHeight: 1.1, color: t.onSecondary, fontWeight: 700 }}>{t.names}</div>
        <div style={{ display: "flex", marginTop: 22, fontSize: 30, color: t.onSecondary, opacity: 0.75 }}>{t.line}</div>
        {input.companyName ? (
          <div style={{ display: "flex", marginTop: 40, fontSize: 24, fontWeight: 700, color: t.onSecondary, opacity: 0.9 }}>{`— Team ${input.companyName}`}</div>
        ) : null}
      </div>
      <div style={{ width: 420, display: "flex", alignItems: "center", justifyContent: "center", background: t.primary }}>
        <div
          style={{
            width: 280,
            height: 280,
            borderRadius: 999,
            background: "#ffffff",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            border: `10px solid ${t.secondary}`,
          }}
        >
          <div style={{ display: "flex", fontSize: t.badge.length > 2 ? 84 : 120, fontWeight: 700, color: t.secondary, lineHeight: 1 }}>{t.badge}</div>
          {t.badgeLabel ? <div style={{ display: "flex", marginTop: 8, fontSize: 26, letterSpacing: 6, fontWeight: 700, color: t.primary }}>{t.badgeLabel}</div> : null}
        </div>
      </div>
    </div>
  );
}

/** Instagram, 1080×1350 (4:5): a bold, colourful poster — confetti dots, a big badge, the name large. */
function instagramCard(input: CardInput) {
  const t = cardText(input);
  const nameSize = t.names.length > 60 ? 64 : t.names.length > 32 ? 84 : 112;
  const dots: Array<[number, number, number, string]> = [
    // Only in the coloured margin around the white card (x 80–1000, y 120–1230).
    [14, 36, 52, t.secondary],
    [930, 22, 80, "#ffffff"],
    [1018, 480, 40, t.secondary],
    [18, 720, 40, "#ffffff"],
    [860, 1254, 64, t.secondary],
    [150, 1250, 76, "#ffffff"],
    [520, 44, 30, "#ffffff"],
  ];
  return (
    <div style={{ width: 1080, height: 1350, display: "flex", position: "relative", background: t.primary }}>
      {dots.map(([x, y, size, color], i) => (
        <div
          key={i}
          style={{ position: "absolute", left: x, top: y, width: size, height: size, borderRadius: 999, background: color, opacity: 0.35, display: "flex" }}
        />
      ))}
      <div
        style={{
          position: "absolute",
          left: 80,
          top: 120,
          width: 920,
          height: 1110,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
          borderRadius: 64,
          padding: 72,
        }}
      >
        <div
          style={{
            width: 300,
            height: 300,
            borderRadius: 999,
            background: t.secondary,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            border: `14px solid ${t.primary}`,
          }}
        >
          <div style={{ display: "flex", fontSize: t.badge.length > 2 ? 96 : 140, fontWeight: 700, color: t.onSecondary, lineHeight: 1 }}>{t.badge}</div>
          {t.badgeLabel ? <div style={{ display: "flex", marginTop: 6, fontSize: 28, letterSpacing: 6, fontWeight: 700, color: t.primary }}>{t.badgeLabel}</div> : null}
        </div>
        <div style={{ display: "flex", marginTop: 64, fontSize: 64, fontWeight: 700, color: t.primary, textAlign: "center" }}>{t.title}</div>
        <div
          style={{
            display: "flex",
            marginTop: 28,
            fontSize: nameSize,
            lineHeight: 1.1,
            fontWeight: 700,
            color: t.secondary,
            textAlign: "center",
            justifyContent: "center",
          }}
        >
          {t.names}
        </div>
        <div style={{ display: "flex", marginTop: 32, fontSize: 40, color: "#55556b", textAlign: "center" }}>{t.line}</div>
        {t.logo || input.companyName ? (
          <div style={{ display: "flex", alignItems: "center", marginTop: 64 }}>
            {t.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.logo} alt="" height={72} style={{ height: 72, objectFit: "contain", marginRight: input.companyName ? 24 : 0 }} />
            ) : null}
            {input.companyName ? <div style={{ display: "flex", fontSize: 34, fontWeight: 700, color: t.secondary }}>{`Team ${input.companyName}`}</div> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// --- Campaign cards (Diwali, New Year, announcements): headline + line, no person ---

export interface CampaignCardInput {
  headline: string;
  subline: string;
  companyName: string;
  brand: CardInput["brand"];
}

function campaignColours(input: CampaignCardInput) {
  const primary = normalizeHex(input.brand?.primaryColor ?? "") ?? DEFAULT_PRIMARY_COLOR;
  const secondary = normalizeHex(input.brand?.secondaryColor ?? "") ?? DEFAULT_SECONDARY_COLOR;
  return {
    primary,
    secondary,
    onSecondary: readableTextOn(secondary),
    logo: input.brand?.logoUrl?.startsWith("https://") ? input.brand.logoUrl : null,
  };
}

/** LinkedIn, 1200×627: the headline large on the brand colour, the logo or company on a white panel. */
function campaignLinkedinCard(input: CampaignCardInput) {
  const c = campaignColours(input);
  const size = input.headline.length > 40 ? 52 : input.headline.length > 22 ? 66 : 84;
  return (
    <div style={{ width: 1200, height: 627, display: "flex", background: c.secondary }}>
      <div style={{ width: 16, height: 627, display: "flex", background: c.primary }} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "56px 72px" }}>
        {input.companyName ? (
          <div style={{ display: "flex", fontSize: 24, letterSpacing: 6, color: c.primary, fontWeight: 700 }}>{input.companyName.toUpperCase()}</div>
        ) : null}
        <div style={{ display: "flex", marginTop: 20, fontSize: size, lineHeight: 1.1, color: c.onSecondary, fontWeight: 700 }}>{input.headline}</div>
        {input.subline ? <div style={{ display: "flex", marginTop: 26, fontSize: 32, color: c.onSecondary, opacity: 0.78 }}>{input.subline}</div> : null}
        <div style={{ display: "flex", marginTop: 40, width: 120, height: 8, borderRadius: 999, background: c.primary }} />
      </div>
      <div style={{ width: 360, display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff", padding: 40 }}>
        {c.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.logo} alt="" width={260} height={260} style={{ width: 260, height: 260, objectFit: "contain" }} />
        ) : (
          <div
            style={{
              width: 240,
              height: 240,
              borderRadius: 999,
              background: c.primary,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: readableTextOn(c.primary),
              fontSize: 110,
              fontWeight: 700,
            }}
          >
            {(input.companyName.trim()[0] ?? input.headline.trim()[0] ?? "★").toUpperCase()}
          </div>
        )}
      </div>
    </div>
  );
}

/** Instagram, 1080×1350 (4:5): a festive poster — dots around a white card, headline large. */
function campaignInstagramCard(input: CampaignCardInput) {
  const c = campaignColours(input);
  const size = input.headline.length > 40 ? 76 : input.headline.length > 22 ? 96 : 124;
  const dots: Array<[number, number, number, string]> = [
    [14, 36, 52, c.secondary],
    [930, 22, 80, "#ffffff"],
    [1018, 480, 40, c.secondary],
    [18, 720, 40, "#ffffff"],
    [860, 1254, 64, c.secondary],
    [150, 1250, 76, "#ffffff"],
    [520, 44, 30, "#ffffff"],
  ];
  return (
    <div style={{ width: 1080, height: 1350, display: "flex", position: "relative", background: c.primary }}>
      {dots.map(([x, y, s, color], i) => (
        <div key={i} style={{ position: "absolute", left: x, top: y, width: s, height: s, borderRadius: 999, background: color, opacity: 0.35, display: "flex" }} />
      ))}
      <div
        style={{
          position: "absolute",
          left: 80,
          top: 120,
          width: 920,
          height: 1110,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
          borderRadius: 64,
          padding: 80,
        }}
      >
        {c.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.logo} alt="" height={130} style={{ height: 130, marginBottom: 64, objectFit: "contain" }} />
        ) : (
          <div style={{ display: "flex", width: 140, height: 12, borderRadius: 999, background: c.secondary, marginBottom: 64 }} />
        )}
        <div style={{ display: "flex", fontSize: size, lineHeight: 1.08, fontWeight: 700, color: c.primary, textAlign: "center", justifyContent: "center" }}>
          {input.headline}
        </div>
        {input.subline ? (
          <div style={{ display: "flex", marginTop: 44, fontSize: 44, lineHeight: 1.3, color: "#55556b", textAlign: "center", justifyContent: "center" }}>
            {input.subline}
          </div>
        ) : null}
        {input.companyName ? (
          <div
            style={{
              display: "flex",
              marginTop: 80,
              padding: "18px 44px",
              borderRadius: 999,
              background: c.secondary,
              color: c.onSecondary,
              fontSize: 34,
              fontWeight: 700,
            }}
          >
            {`Team ${input.companyName}`}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A campaign card as JPEG bytes (LinkedIn wide or Instagram tall). */
export async function renderCampaignCard(input: CampaignCardInput, format: "linkedin" | "instagram"): Promise<Buffer> {
  const design = format === "linkedin" ? campaignLinkedinCard(input) : campaignInstagramCard(input);
  const png = await new ImageResponse(design, CARD_SIZES[format]).arrayBuffer();
  return sharp(Buffer.from(png)).flatten({ background: "#ffffff" }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

/** Draws a campaign card and stores it publicly; returns its URL. */
export async function createCampaignCard(tenantId: string, campaignId: string, input: CampaignCardInput, format: "linkedin" | "instagram"): Promise<string> {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(campaignId)) throw new MailerError("That campaign doesn't exist.");
  return storeCard(tenantId, `campaign-${campaignId}-${format}`, await renderCampaignCard(input, format));
}

// --- "The email itself" as the post image (drawn in the admin's browser) ----------

/** Instagram's own limit for a feed image. */
export const CAMPAIGN_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

const emailImageName = (campaignId: string, network: "linkedin" | "instagram") => `campaign-${campaignId}-${network}-email`;

/**
 * A one-time link the browser PUTs the picture of the email to (JPEG), and
 * where it can be loaded from afterwards — Instagram fetches it from there.
 */
export async function createCampaignImageUpload(
  tenantId: string,
  campaignId: string,
  network: "linkedin" | "instagram",
  size: unknown,
): Promise<{ signedUrl: string; publicUrl: string }> {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(campaignId)) throw new MailerError("That campaign doesn't exist.");
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) throw new MailerError("The picture of the email couldn't be made — try again.");
  if (size > CAMPAIGN_IMAGE_MAX_BYTES) throw new MailerError("The picture of the email is over 8 MB — shorten the email or use a simple card.");
  const path = `${folderFor(tenantId)}${emailImageName(campaignId, network)}-${randomUUID().slice(0, 8)}.jpg`;
  try {
    const storage = supabaseAdmin().storage.from(BUCKET);
    const { data, error } = await storage.createSignedUploadUrl(path);
    if (error || !data) throw error ?? new Error("no signed url");
    return { signedUrl: data.signedUrl, publicUrl: storage.getPublicUrl(path).data.publicUrl };
  } catch {
    throw new MailerError("Couldn't start the image upload — please try again.");
  }
}

/** True when `url` is a picture of this campaign's email for `network`, uploaded by this company. */
export function ownCampaignImage(tenantId: string, campaignId: string, network: "linkedin" | "instagram", url: unknown): boolean {
  if (typeof url !== "string") return false;
  const prefix = supabaseAdmin().storage.from(BUCKET).getPublicUrl(folderFor(tenantId)).data.publicUrl;
  if (!url.startsWith(prefix)) return false;
  const name = url.slice(prefix.length);
  return name.startsWith(`${emailImageName(campaignId, network)}-`) && /^[A-Za-z0-9-]+-[0-9a-f]{8}\.jpg$/.test(name);
}

const DESIGNS: Record<CardFormat, (input: CardInput) => React.ReactElement> = {
  square: squareCard,
  linkedin: linkedinCard,
  instagram: instagramCard,
};

/** The card as JPEG bytes. */
export async function renderSocialCard(input: CardInput, format: CardFormat = "square"): Promise<Buffer> {
  const png = await new ImageResponse(DESIGNS[format](input), CARD_SIZES[format]).arrayBuffer();
  return sharp(Buffer.from(png)).flatten({ background: "#ffffff" }).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

/** Draws the card and stores it publicly; returns its URL. */
export async function createSocialCard(tenantId: string, postId: string, input: CardInput, format: CardFormat = "square"): Promise<string> {
  const jpeg = await renderSocialCard(input, format);
  const suffix = format === "square" ? "" : `-${format}`;
  return storeCard(tenantId, `${postId}${suffix}`, jpeg);
}

/** Stores a card JPEG publicly under a fresh name (old URLs stay valid until removed); returns its URL. */
async function storeCard(tenantId: string, name: string, jpeg: Buffer): Promise<string> {
  const path = `${folderFor(tenantId)}${name}-${randomUUID().slice(0, 8)}.jpg`;
  const storage = supabaseAdmin().storage.from(BUCKET);
  const { error } = await storage.upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  if (error) {
    console.error("[mailer] social card upload failed", { message: error.message });
    throw new MailerError("Couldn't save the card image. Please try again.");
  }
  return storage.getPublicUrl(path).data.publicUrl;
}

/** Best effort: removes an older card for the same post (a leftover file is harmless). */
export async function removeSocialCard(tenantId: string, url: string | null | undefined): Promise<void> {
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
