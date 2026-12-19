import type { AutomationKind, CampaignKind, MailerBrand, MailerEmailContent } from "@/types/mailer";
import { LOGO_TOKEN_PATTERN, MAILER_TOKENS, escapeHtml, renderTokens, type TokenValues } from "@/lib/mailer/tokens";
import { isInlineLogo, normalizeHex, readableTextOn } from "@/lib/mailer/brand";
import { renderHtmlEmail } from "@/lib/mailer/html-email";

/**
 * Builds the responsive HTML email for a campaign/template — table layout
 * and inline styles so it renders the same in Gmail, Outlook and phone
 * mail apps, plus one media query that tightens padding on narrow screens.
 *
 * The body is plain text written by the host: it is HTML-escaped, then
 * blank lines become paragraphs and single newlines become <br>. Token
 * values are escaped too, so nothing a contact's name or a CSV import
 * contains can inject markup into the email.
 *
 * With a saved brand (Brand Settings) the header turns light and carries
 * the logo, headings use the secondary colour and the button and links the
 * primary colour; the page tint, ornament and eyebrow of the kind stay.
 */

interface Theme {
  headerBg: string;
  headerText: string;
  accent: string;
  pageBg: string;
  cardBg: string;
  text: string;
  muted: string;
  ornament: string;
  eyebrow: string;
}

/** Campaign types plus the automatic birthday/anniversary emails. */
export type EmailTheme = CampaignKind | AutomationKind;

const THEMES: Record<EmailTheme, Theme> = {
  diwali: {
    headerBg: "#5b1a1a",
    headerText: "#ffd27a",
    accent: "#e8a33d",
    pageBg: "#fbf3e6",
    cardBg: "#ffffff",
    text: "#3b2314",
    muted: "#8a6f5a",
    ornament: "🪔 ✨ 🪔",
    eyebrow: "Happy Diwali",
  },
  new_year: {
    headerBg: "#1e1b4b",
    headerText: "#f5d58a",
    accent: "#ff6b57",
    pageBg: "#eef0f8",
    cardBg: "#ffffff",
    text: "#1e1b4b",
    muted: "#6b6a8a",
    ornament: "✨ 🎆 ✨",
    eyebrow: "Happy New Year",
  },
  invitation: {
    headerBg: "#ff6b57",
    headerText: "#ffffff",
    accent: "#e5503c",
    pageBg: "#fdf6ec",
    cardBg: "#ffffff",
    text: "#1e1b4b",
    muted: "#6b6a8a",
    ornament: "💌",
    eyebrow: "You're invited",
  },
  announcement: {
    headerBg: "#1e1b4b",
    headerText: "#ffffff",
    accent: "#ff6b57",
    pageBg: "#f4f4f7",
    cardBg: "#ffffff",
    text: "#1e1b4b",
    muted: "#6b6a8a",
    ornament: "📣",
    eyebrow: "Announcement",
  },
  birthday: {
    headerBg: "#be185d",
    headerText: "#ffffff",
    accent: "#db2777",
    pageBg: "#fdf2f8",
    cardBg: "#ffffff",
    text: "#3b0a24",
    muted: "#8a5a72",
    ornament: "🎂 🎈 🎉",
    eyebrow: "Happy Birthday",
  },
  hr_birthday_reminder: {
    headerBg: "#1e1b4b",
    headerText: "#ffffff",
    accent: "#ff6b57",
    pageBg: "#eef0f8",
    cardBg: "#ffffff",
    text: "#1e1b4b",
    muted: "#6b6a8a",
    ornament: "🔔",
    eyebrow: "Birthday reminder",
  },
  work_anniversary: {
    headerBg: "#0f766e",
    headerText: "#ecfeff",
    accent: "#0d9488",
    pageBg: "#effaf8",
    cardBg: "#ffffff",
    text: "#123b37",
    muted: "#5b7d78",
    ornament: "🎉 🏆 🎉",
    eyebrow: "Work Anniversary",
  },
  birthday_announcement: {
    headerBg: "#be185d",
    headerText: "#ffffff",
    accent: "#db2777",
    pageBg: "#fdf2f8",
    cardBg: "#ffffff",
    text: "#3b0a24",
    muted: "#8a5a72",
    ornament: "🎂",
    eyebrow: "Team celebration",
  },
  anniversary_announcement: {
    headerBg: "#0f766e",
    headerText: "#ecfeff",
    accent: "#0d9488",
    pageBg: "#effaf8",
    cardBg: "#ffffff",
    text: "#123b37",
    muted: "#5b7d78",
    ornament: "🏆",
    eyebrow: "Team celebration",
  },
};

/** Turns http(s) links in already-escaped text into links (so a meeting link in the message can be clicked). */
function linkify(escaped: string, color: string): string {
  return escaped.replace(/\bhttps?:\/\/[^\s<]+/g, (raw) => {
    // Leave trailing punctuation out of the link ("…/abc." → "…/abc" + ".").
    const match = /^(.*?)([.,!?)\]]*)$/.exec(raw);
    const url = match?.[1] ?? raw;
    const tail = match?.[2] ?? "";
    const safe = safeHttpUrl(url.replace(/&amp;/g, "&"));
    return safe ? `<a href="${escapeHtml(safe)}" target="_blank" style="color:${color};">${url}</a>${tail}` : raw;
  });
}

/** Only http(s) links become a button — anything else (javascript:, data:, typos) is dropped. */
export function safeHttpUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** Only an https URL or the inline PNG the Brand Settings form made can become the logo image. */
function brandLogoSrc(url: string | null): string | null {
  if (!url) return null;
  if (isInlineLogo(url)) return url;
  const safe = safeHttpUrl(url);
  return safe && safe.startsWith("https:") ? safe : null;
}

/** Stands in for {{logo}} between token rendering and HTML building; stripped from token values so a contact field can't fake it. */
const LOGO_MARK = "\u0000LOGO\u0000";

/** Renders the body's tokens, keeping each {{logo}} as LOGO_MARK. */
function renderBodyTokens(body: string, values: TokenValues): string {
  return body
    .split(LOGO_TOKEN_PATTERN)
    .map((part) => renderTokens(part, values).replace(/\u0000/g, ""))
    .join(LOGO_MARK);
}

/**
 * `logoSrc` turns each {{logo}} into the logo: centred on its own when it's
 * alone on a line, inline (text height) inside a sentence. Without a logo
 * the token disappears.
 */
export function bodyToHtml(body: string, color: string, logoSrc: string | null = null, logoAlt = "Logo"): string {
  const img = (block: boolean) =>
    logoSrc
      ? block
        ? `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(logoAlt)}" height="56" style="display:inline-block;height:56px;width:auto;max-width:240px;border:0;outline:none;text-decoration:none;">`
        : `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(logoAlt)}" height="28" style="display:inline-block;height:28px;width:auto;max-width:160px;vertical-align:middle;border:0;outline:none;text-decoration:none;">`
      : "";
  return body
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .flatMap((p) => {
      // A {{logo}} alone on a line becomes its own centred block.
      const out: string[] = [];
      let lines: string[] = [];
      const flush = () => {
        const text = lines.join("\n").trim();
        lines = [];
        if (!text.replaceAll(LOGO_MARK, "").trim() && !(logoSrc && text.includes(LOGO_MARK))) return;
        out.push(
          `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${color};">${linkify(escapeHtml(text), "#1a56db").replace(/\n/g, "<br>").replaceAll(LOGO_MARK, img(false))}</p>`,
        );
      };
      for (const line of p.split("\n")) {
        if (line.trim() === LOGO_MARK) {
          flush();
          if (logoSrc) out.push(`<div style="margin:0 0 16px;text-align:center;">${img(true)}</div>`);
        } else {
          lines.push(line);
        }
      }
      flush();
      return out;
    })
    .join("\n");
}

export interface RenderedEmail {
  subject: string;
  preheader: string;
  html: string;
  /** Plain-text alternative (sent alongside the HTML; some mail apps and spam filters prefer it). */
  text: string;
}

export function renderEmail(
  kind: EmailTheme,
  content: MailerEmailContent,
  values: TokenValues,
  options: {
    /** The recipient's own unsubscribe link (live sends); previews leave it out. */
    unsubscribeUrl?: string | null;
    /** The company's saved brand (lib/mailer/brand.ts brandOf); null keeps the kind's own look. */
    brand?: Pick<MailerBrand, "logoUrl" | "primaryColor" | "secondaryColor"> | null;
    /** Show the logo in the header (a campaign's "Logo" tick). {{logo}} in the message works either way. */
    headerLogo?: boolean;
    /** False for a picture of the email shown publicly (LinkedIn / Instagram): no "Unsubscribe" line. */
    unsubscribeLine?: boolean;
  } = {},
): RenderedEmail {
  const unsubscribeHref = options.unsubscribeUrl ? safeHttpUrl(options.unsubscribeUrl) : null;
  const unsubscribeLine = options.unsubscribeLine !== false;
  const t = THEMES[kind];
  const primary = options.brand ? normalizeHex(options.brand.primaryColor) : null;
  const secondary = options.brand ? normalizeHex(options.brand.secondaryColor) : null;
  const branded = primary !== null && secondary !== null;
  const logoSrc = branded ? brandLogoSrc(options.brand?.logoUrl ?? null) : null;
  const buttonBg = branded ? primary : t.accent;
  const buttonText = branded ? readableTextOn(primary) : "#ffffff";
  const linkColor = branded ? primary : t.muted;
  const subject = renderTokens(content.subject, values);
  const preheader = renderTokens(content.preheader, values);
  const body = renderBodyTokens(content.body, values);
  const headerLogoSrc = options.headerLogo === false ? null : logoSrc;
  const ctaLabel = renderTokens(content.ctaLabel, values).trim();
  const ctaUrl = safeHttpUrl(renderTokens(content.ctaUrl, values));
  const sentBy = values.sender_name ? `Sent by ${escapeHtml(values.sender_name)} via EveryMoment.` : "Sent via EveryMoment.";
  const sentByText = values.sender_name ? `Sent by ${values.sender_name} via EveryMoment.` : "Sent via EveryMoment.";

  // A full-HTML email (CKEditor / AI): sent as written, plus our footer with the unsubscribe link.
  if (content.html?.trim()) {
    const footerHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr><td align="center" style="padding:16px 24px 28px;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
    <p style="margin:0;font-size:12px;line-height:1.6;color:#6b6a8a;">${sentBy}</p>
    ${unsubscribeLine ? `<p style="margin:4px 0 0;font-size:12px;line-height:1.6;color:#6b6a8a;">Don't want these emails? <a href="${unsubscribeHref ? escapeHtml(unsubscribeHref) : "#"}" target="_blank" style="color:${linkColor};">Unsubscribe</a>.</p>` : ""}
  </td></tr>
</table>`;
    const rendered = renderHtmlEmail(content.html, values, { logoSrc, logoAlt: values.sender_name || "Logo", preheader, footerHtml });
    const text = [rendered.text, "--", sentByText, unsubscribeHref ? `Unsubscribe: ${unsubscribeHref}` : ""].filter(Boolean).join("\n\n");
    return { subject, preheader, html: rendered.html, text };
  }

  // Personal letter: reads like an email a person typed — no header, colours,
  // images or "via EveryMoment" branding (the signals Gmail uses for Promotions).
  // The unsubscribe line stays, small and plain.
  if (content.style === "personal") {
    const link = ctaLabel && ctaUrl
      ? `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#222222;">${escapeHtml(ctaLabel)}: <a href="${escapeHtml(ctaUrl)}" target="_blank" style="color:#1a56db;">${escapeHtml(ctaUrl)}</a></p>`
      : "";
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<div style="max-width:600px;padding:24px 20px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#222222;">
${bodyToHtml(body, "#222222", logoSrc, values.sender_name || "Logo").replace(/font-size:16px/g, "font-size:15px")}
${link}
${unsubscribeLine ? `<p style="margin:32px 0 0;font-size:12px;line-height:1.5;color:#888888;">Don't want these emails? <a href="${unsubscribeHref ? escapeHtml(unsubscribeHref) : "#"}" target="_blank" style="color:#888888;">Unsubscribe</a></p>` : ""}
</div>
</body>
</html>`;
    const text = [
      body.replaceAll(LOGO_MARK, "").replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(),
      ctaLabel && ctaUrl ? `${ctaLabel}: ${ctaUrl}` : "",
      unsubscribeHref ? `Unsubscribe: ${unsubscribeHref}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    return { subject, preheader, html, text };
  }

  const button =
    ctaLabel && ctaUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 8px;">
          <tr><td style="border-radius:999px;background:${buttonBg};">
            <a href="${escapeHtml(ctaUrl)}" target="_blank" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:600;color:${buttonText};text-decoration:none;border-radius:999px;">${escapeHtml(ctaLabel)}</a>
          </td></tr>
        </table>`
      : "";

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${escapeHtml(subject)}</title>
<style>
  body { margin:0; padding:0; }
  @media (max-width: 620px) {
    .em-outer { padding:12px !important; }
    .em-pad { padding:24px 20px !important; }
    .em-title { font-size:24px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${t.pageBg};font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${t.pageBg};">
  <tr><td class="em-outer" align="center" style="padding:32px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:${t.cardBg};border-radius:16px;overflow:hidden;">
      ${
        branded
          ? `<tr><td style="height:6px;line-height:6px;font-size:0;background:${primary};">&nbsp;</td></tr>
      <tr><td class="em-pad" align="center" style="background:${t.cardBg};padding:32px 32px 8px;">
        ${headerLogoSrc ? `<img src="${escapeHtml(headerLogoSrc)}" alt="${escapeHtml(values.sender_name || "Logo")}" height="56" style="display:block;margin:0 auto 18px;height:56px;width:auto;max-width:240px;border:0;outline:none;text-decoration:none;">` : ""}
        <div style="font-size:22px;line-height:1;">${t.ornament}</div>
        <div style="margin-top:12px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${primary};">${escapeHtml(t.eyebrow)}</div>
        <h1 class="em-title" style="margin:10px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.25;font-weight:normal;color:${secondary};">${escapeHtml(subject)}</h1>
      </td></tr>`
          : `<tr><td class="em-pad" align="center" style="background:${t.headerBg};padding:36px 32px;">
        <div style="font-size:26px;line-height:1;">${t.ornament}</div>
        <div style="margin-top:14px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${t.headerText};opacity:0.85;">${escapeHtml(t.eyebrow)}</div>
        <h1 class="em-title" style="margin:10px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.25;font-weight:normal;color:${t.headerText};">${escapeHtml(subject)}</h1>
      </td></tr>`
      }
      <tr><td class="em-pad" style="padding:36px 40px 28px;">
        ${bodyToHtml(body, t.text, logoSrc, values.sender_name || "Logo")}
        ${button}
      </td></tr>
      <tr><td class="em-pad" style="padding:20px 40px 32px;border-top:1px solid rgba(0,0,0,0.06);">
        <p style="margin:0;font-size:13px;line-height:1.6;color:${t.muted};">${sentBy}</p>
        ${unsubscribeLine ? `<p style="margin:6px 0 0;font-size:12px;line-height:1.6;color:${t.muted};">Don't want these emails? <a href="${unsubscribeHref ? escapeHtml(unsubscribeHref) : "#"}" target="_blank" style="color:${linkColor};">Unsubscribe</a>.</p>` : ""}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  const text = [
    body.replaceAll(LOGO_MARK, "").replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(),
    ctaLabel && ctaUrl ? `${ctaLabel}: ${ctaUrl}` : "",
    "--",
    values.sender_name ? `Sent by ${values.sender_name} via EveryMoment.` : "Sent via EveryMoment.",
    unsubscribeHref ? `Unsubscribe: ${unsubscribeHref}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return { subject, preheader, html, text };
}

/**
 * The current simple-text email as an editable HTML document — the starting
 * point when a template/campaign switches to the HTML editor. Tokens stay as
 * {{tokens}}, the logo becomes {{logo}} again, and the preheader and footer
 * are left out because every HTML email gets them added when it's rendered.
 */
export function starterEmailHtml(
  kind: EmailTheme,
  content: MailerEmailContent,
  options: { brand?: Pick<MailerBrand, "logoUrl" | "primaryColor" | "secondaryColor"> | null; headerLogo?: boolean } = {},
): string {
  const asTyped = Object.fromEntries(MAILER_TOKENS.map((t) => [t.token, `{{${t.token}}}`])) as TokenValues;
  const { html } = renderEmail(kind, { ...content, html: "" }, asTyped, { brand: options.brand, headerLogo: options.headerLogo });
  const logoSrc = options.brand ? brandLogoSrc(options.brand.logoUrl) : null;
  let doc = html
    .replace(/<div style="display:none;max-height:0;overflow:hidden;opacity:0;">[\s\S]*?<\/div>\n?/, "")
    .replace(/\s*<tr><td class="em-pad" style="padding:20px 40px 32px;border-top:[\s\S]*?<\/td><\/tr>/, "");
  if (logoSrc) {
    const src = escapeHtml(logoSrc).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    doc = doc.replace(new RegExp(`<img src="${src}"[^>]*>`, "g"), "{{logo}}");
  }
  return doc;
}
