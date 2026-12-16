import "server-only";

import { SITE_URL } from "@/lib/constants";

/**
 * Posts EveryMoment pages to EveryMoment's own social accounts:
 * a Facebook Page, the Instagram professional account linked to it, and
 * a personal LinkedIn profile. Used by the social-share MCP connector
 * (services/social-share-mcp.ts, app/api/mcp/[secret]/route.ts).
 *
 * Every platform is optional: one whose env vars are missing reports
 * "not configured" instead of failing the others.
 *
 * Env vars (see .env.example):
 *   FACEBOOK_PAGE_ID, FACEBOOK_PAGE_ACCESS_TOKEN
 *   INSTAGRAM_ACCOUNT_ID            (uses the Page token above)
 *   LINKEDIN_ACCESS_TOKEN, LINKEDIN_PERSON_ID (optional, looked up if unset)
 *   LINKEDIN_ORGANIZATION_ID        (optional: post as this company page instead of the person)
 *   MICROLINK_API_KEY               (optional: higher screenshot limits)
 *   META_GRAPH_VERSION              (default v25.0)
 *   LINKEDIN_API_VERSION            (YYYYMM, default 202610)
 *   SOCIAL_SHARE_ALLOWED_HOSTS      (comma list, default the site's own host)
 */

export type Platform = "facebook" | "instagram" | "linkedin";
export const PLATFORMS: readonly Platform[] = ["facebook", "instagram", "linkedin"];

export type ShareResult =
  | { platform: Platform; ok: true; postId: string; url: string | null }
  | { platform: Platform; ok: false; error: string };

export interface PagePreview {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
}

/** Swappable in tests. */
export const deps = {
  fetch: (input: string, init?: RequestInit) => fetch(input, init),
  sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
};

const TIMEOUT_MS = 15_000;
const env = (name: string) => process.env[name]?.trim() || undefined;
const graphBase = () => `https://graph.facebook.com/${env("META_GRAPH_VERSION") ?? "v25.0"}`;

export function configuredPlatforms(): Record<Platform, boolean> {
  return {
    facebook: Boolean(env("FACEBOOK_PAGE_ID") && env("FACEBOOK_PAGE_ACCESS_TOKEN")),
    instagram: Boolean(env("INSTAGRAM_ACCOUNT_ID") && (env("INSTAGRAM_ACCESS_TOKEN") ?? env("FACEBOOK_PAGE_ACCESS_TOKEN"))),
    linkedin: Boolean(env("LINKEDIN_ACCESS_TOKEN")),
  };
}

// ── Which pages may be shared ────────────────────────────────────────────

function allowedHosts(): string[] {
  const listed = env("SOCIAL_SHARE_ALLOWED_HOSTS");
  if (listed) return listed.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const host = new URL(SITE_URL).hostname.toLowerCase();
  const bare = host.replace(/^www\./, "");
  return [bare, `www.${bare}`];
}

/** Only https pages on EveryMoment's own domain can be posted, so a leaked or misused connector can't push arbitrary links. */
export function checkShareUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: "That isn't a valid link." };
  }
  if (url.protocol !== "https:") return { ok: false, error: "Only https links can be shared." };
  const hosts = allowedHosts();
  if (!hosts.includes(url.hostname.toLowerCase())) {
    return { ok: false, error: `Only pages on ${hosts.join(" / ")} can be shared.` };
  }
  return { ok: true, url: url.toString() };
}

// ── Page preview (Open Graph tags) ───────────────────────────────────────

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function metaContent(html: string, key: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (name?.toLowerCase() !== key) continue;
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (content) return decodeEntities(content.trim());
  }
  return null;
}

export async function readPagePreview(rawUrl: string): Promise<PagePreview> {
  const checked = checkShareUrl(rawUrl);
  if (!checked.ok) throw new Error(checked.error);
  const res = await deps.fetch(checked.url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "EveryMoment-Share/1.0" } });
  if (!res.ok) throw new Error(`The page returned HTTP ${res.status}.`);
  const html = await res.text();
  const title = metaContent(html, "og:title") ?? (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() || null);
  const image = metaContent(html, "og:image");
  return {
    url: checked.url,
    title: title ? decodeEntities(title) : null,
    description: metaContent(html, "og:description") ?? metaContent(html, "description"),
    image: image ? new URL(image, checked.url).toString() : null,
  };
}

// ── Page screenshot ──────────────────────────────────────────────────────

export interface PageScreenshot {
  url: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
}

/**
 * Screenshot of the FIRST SCREEN of an EveryMoment page (what a visitor sees
 * on opening it, not the whole scroll), via Microlink. 1200×630 at 1.2×
 * gives a 1440×756 JPEG: LinkedIn's feed shape, and inside Instagram's
 * publishing limits (≤1440 px wide, aspect ratio ≤1.91:1). Works
 * without a key (about 50 a day); set MICROLINK_API_KEY for more. Returns a
 * public image URL on Microlink's CDN, which can be previewed and posted.
 */
export async function takeScreenshot(rawUrl: string): Promise<PageScreenshot> {
  const checked = checkShareUrl(rawUrl);
  if (!checked.ok) throw new Error(checked.error);
  const key = env("MICROLINK_API_KEY");
  const params = new URLSearchParams({
    url: checked.url,
    screenshot: "true",
    "screenshot.type": "jpeg",
    "viewport.width": "1200",
    "viewport.height": "630",
    "viewport.deviceScaleFactor": "1.2",
    waitForTimeout: "3000",
    meta: "false",
  });
  const res = await deps.fetch(`${key ? "https://pro.microlink.io" : "https://api.microlink.io"}/?${params}`, {
    headers: key ? { "x-api-key": key } : {},
    signal: AbortSignal.timeout(25_000),
  });
  const body = await readJson(res);
  const shot = (body.data as { screenshot?: { url?: string; width?: number; height?: number; size?: number } } | undefined)?.screenshot;
  if (!res.ok || body.status !== "success" || !shot?.url) {
    const why = (body.message as string | undefined) ?? `HTTP ${res.status}`;
    throw new Error(`Couldn't take a screenshot of the page (${why}). The free screenshot limit is about 50 a day; set MICROLINK_API_KEY for more.`);
  }
  return { url: shot.url, width: shot.width ?? null, height: shot.height ?? null, bytes: shot.size ?? null };
}

/** Caption plus the page link on its own line, unless the caption already contains it. */
export function withLink(caption: string, url: string): string {
  return caption.includes(url) ? caption : `${caption.trimEnd()}\n\n👉 ${url}`;
}

// ── Platform calls ───────────────────────────────────────────────────────

async function readJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return { raw: text.slice(0, 300) };
  }
}

function apiError(platform: string, status: number, body: Record<string, unknown>): Error {
  const err = body.error as { message?: string } | string | undefined;
  const message = typeof err === "string" ? err : err?.message ?? (body.message as string | undefined) ?? (body.raw as string | undefined);
  return new Error(`${platform} API error (HTTP ${status})${message ? `: ${message}` : ""}`);
}

async function graphPost(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await deps.fetch(`${graphBase()}${path}`, {
    method: "POST",
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await readJson(res);
  if (!res.ok || body.error) throw apiError("Meta", res.status, body);
  return body;
}

async function graphGet(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await deps.fetch(`${graphBase()}${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = await readJson(res);
  if (!res.ok || body.error) throw apiError("Meta", res.status, body);
  return body;
}

async function postToFacebook(url: string, caption: string, screenshotUrl: string | null): Promise<{ postId: string; url: string | null }> {
  const pageId = env("FACEBOOK_PAGE_ID")!;
  const token = env("FACEBOOK_PAGE_ACCESS_TOKEN")!;
  const body = screenshotUrl
    ? await graphPost(`/${pageId}/photos`, { url: screenshotUrl, caption: withLink(caption, url), access_token: token })
    : await graphPost(`/${pageId}/feed`, { message: caption, link: url, access_token: token });
  const postId = String(body.post_id ?? body.id ?? "");
  return { postId, url: postId ? `https://www.facebook.com/${postId}` : null };
}

async function postToInstagram(url: string, caption: string, imageUrl: string): Promise<{ postId: string; url: string | null }> {
  const igId = env("INSTAGRAM_ACCOUNT_ID")!;
  const token = (env("INSTAGRAM_ACCESS_TOKEN") ?? env("FACEBOOK_PAGE_ACCESS_TOKEN"))!;
  // Links in Instagram captions aren't clickable, but the URL is still useful text.
  const fullCaption = withLink(caption, url).slice(0, 2200);

  const container = await graphPost(`/${igId}/media`, { image_url: imageUrl, caption: fullCaption, access_token: token });
  const creationId = String(container.id ?? "");
  if (!creationId) throw new Error("Instagram didn't return a media container id.");

  // Instagram fetches the image asynchronously; wait until the container is ready.
  for (let attempt = 0; attempt < 6; attempt++) {
    const status = await graphGet(`/${creationId}`, { fields: "status_code", access_token: token });
    if (status.status_code === "FINISHED") break;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error(`Instagram couldn't process the image (${String(status.status_code)}). Check that the image URL is public and a JPEG/PNG.`);
    }
    await deps.sleep(1500);
  }

  const published = await graphPost(`/${igId}/media_publish`, { creation_id: creationId, access_token: token });
  const postId = String(published.id ?? "");
  let permalink: string | null = null;
  try {
    permalink = (await graphGet(`/${postId}`, { fields: "permalink", access_token: token })).permalink as string;
  } catch {
    // The post is live either way; the link is a nice-to-have.
  }
  return { postId, url: permalink ?? null };
}

/** LinkedIn's "little text format" treats these as markup; unescaped they make the post fail. */
export function escapeLinkedInText(text: string): string {
  return text.replace(/[\\|{}@[\]()<>#*_~]/g, (ch) => `\\${ch}`);
}

let cachedPersonId: string | null = null;

async function linkedInPersonId(token: string): Promise<string> {
  const fromEnv = env("LINKEDIN_PERSON_ID");
  if (fromEnv) return fromEnv.replace(/^urn:li:person:/, "");
  if (cachedPersonId) return cachedPersonId;
  const res = await deps.fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await readJson(res);
  if (!res.ok || typeof body.sub !== "string") {
    throw new Error(
      `Couldn't look up your LinkedIn member id (HTTP ${res.status}). Make a new token with the openid, profile and w_member_social scopes, or set LINKEDIN_PERSON_ID.`,
    );
  }
  cachedPersonId = body.sub;
  return body.sub;
}

/** Who LinkedIn posts appear from: the EveryMoment company page when LINKEDIN_ORGANIZATION_ID is set, otherwise the token owner's profile. */
async function linkedInAuthor(token: string): Promise<string> {
  const org = env("LINKEDIN_ORGANIZATION_ID");
  if (org) return `urn:li:organization:${org.replace(/^urn:li:organization:/, "")}`;
  return `urn:li:person:${await linkedInPersonId(token)}`;
}

/** For list_social_accounts: checks the LinkedIn token actually works (personal profile mode). */
export async function describeLinkedIn(): Promise<string> {
  const token = env("LINKEDIN_ACCESS_TOKEN");
  if (!token) return "not set up";
  const org = env("LINKEDIN_ORGANIZATION_ID");
  if (org) return `ready: posts as the company page (organization ${org.replace(/^urn:li:organization:/, "")})`;
  try {
    await linkedInPersonId(token);
    return "ready: posts to your personal profile";
  } catch (err) {
    return `token problem: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export function linkedInHeaders(token: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    "linkedin-version": env("LINKEDIN_API_VERSION") ?? "202610",
    "x-restli-protocol-version": "2.0.0",
  };
}

const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

/** Downloads the image and uploads it to LinkedIn; returns its urn:li:image id. */
async function uploadLinkedInImage(token: string, owner: string, imageUrl: string): Promise<string> {
  const img = await deps.fetch(imageUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!img.ok) throw new Error(`Couldn't download the screenshot (HTTP ${img.status}).`);
  const bytes = await img.arrayBuffer();
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("The screenshot is too large for LinkedIn. Try the link card style instead.");

  const init = await deps.fetch("https://api.linkedin.com/rest/images?action=initializeUpload", {
    method: "POST",
    headers: linkedInHeaders(token),
    body: JSON.stringify({ initializeUploadRequest: { owner } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const initBody = await readJson(init);
  const value = initBody.value as { uploadUrl?: string; image?: string } | undefined;
  if (!init.ok || !value?.uploadUrl || !value.image) throw apiError("LinkedIn image upload", init.status, initBody);

  const put = await deps.fetch(value.uploadUrl, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" },
    body: bytes,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!put.ok) throw apiError("LinkedIn image upload", put.status, await readJson(put));
  return value.image;
}

async function postToLinkedIn(
  url: string,
  caption: string,
  preview: PagePreview | null,
  screenshotUrl: string | null,
): Promise<{ postId: string; url: string | null }> {
  const token = env("LINKEDIN_ACCESS_TOKEN")!;
  return postPageToLinkedIn({ token, author: await linkedInAuthor(token), url, caption, preview, screenshotUrl });
}

/** Screenshots we accept from the browser come from Microlink's CDN only, so the server never downloads arbitrary URLs. */
export function isScreenshotUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && (u.hostname === "microlink.io" || u.hostname.endsWith(".microlink.io"));
  } catch {
    return false;
  }
}

/**
 * Posts a page to LinkedIn as `author` (urn:li:person:… or
 * urn:li:organization:…) with the given token. With a screenshot: an image
 * post with the link in the text; without: a link card. Shared by the
 * connector (EveryMoment's own token) and per-user posting from the
 * dashboard (each user's own token, services/social-connections.ts).
 */
export async function postPageToLinkedIn(input: {
  token: string;
  author: string;
  url: string;
  caption: string;
  preview: PagePreview | null;
  screenshotUrl: string | null;
}): Promise<{ postId: string; url: string | null }> {
  const { token, author, url, caption, preview, screenshotUrl } = input;

  let content: Record<string, unknown>;
  let text = caption;
  if (screenshotUrl) {
    // Image posts can't also carry a link card, so the link goes in the text.
    const imageId = await uploadLinkedInImage(token, author, screenshotUrl);
    content = { media: { id: imageId, altText: `Preview of ${preview?.title ?? url}`.slice(0, 4086) } };
    text = withLink(caption, url);
  } else {
    const article: Record<string, string> = { source: url, title: (preview?.title ?? url).slice(0, 400) };
    if (preview?.description) article.description = preview.description.slice(0, 4086);
    content = { article };
  }

  const res = await deps.fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: linkedInHeaders(token),
    body: JSON.stringify({
      author,
      commentary: escapeLinkedInText(text).slice(0, 3000),
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      content,
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw apiError("LinkedIn", res.status, await readJson(res));
  const postId = res.headers.get("x-restli-id") ?? "";
  return { postId, url: postId ? `https://www.linkedin.com/feed/update/${postId}` : null };
}

// ── Public entry point ───────────────────────────────────────────────────

export type ShareStyle = "screenshot" | "link";

export async function sharePage(input: {
  url: string;
  caption: string;
  platforms: Platform[];
  /** "screenshot" (default): a screenshot of the page's first screen with the link in the text. "link": a link preview card. */
  style?: ShareStyle;
  /** A screenshot from preview_page, so the post shows exactly what the user approved. Taken fresh if missing. */
  screenshotUrl?: string | null;
  /** Instagram only: a square-ish photo. Defaults to the page's og:image. */
  imageUrl?: string | null;
}): Promise<ShareResult[]> {
  const checked = checkShareUrl(input.url);
  if (!checked.ok) return input.platforms.map((platform) => ({ platform, ok: false, error: checked.error }));
  const style: ShareStyle = input.style ?? "screenshot";

  const configured = configuredPlatforms();
  let preview: PagePreview | null = null;
  try {
    preview = await readPagePreview(checked.url);
  } catch {
    // Facebook/LinkedIn still work without it; Instagram needs an image (checked below).
  }

  const platforms = [...new Set(input.platforms)];
  let screenshotUrl: string | null = null;
  let screenshotError: string | null = null;
  if (style === "screenshot" && platforms.some((p) => p !== "instagram" && configured[p])) {
    if (input.screenshotUrl && /^https:\/\//i.test(input.screenshotUrl)) {
      screenshotUrl = input.screenshotUrl;
    } else {
      try {
        screenshotUrl = (await takeScreenshot(checked.url)).url;
      } catch (err) {
        screenshotError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  const results: ShareResult[] = [];
  for (const platform of platforms) {
    if (!configured[platform]) {
      results.push({ platform, ok: false, error: `${platform} isn't configured on the server (missing env vars).` });
      continue;
    }
    try {
      let posted: { postId: string; url: string | null };
      if (platform !== "instagram" && screenshotError) throw new Error(screenshotError);
      if (platform === "facebook") {
        posted = await postToFacebook(checked.url, input.caption, screenshotUrl);
      } else if (platform === "linkedin") {
        posted = await postToLinkedIn(checked.url, input.caption, preview, screenshotUrl);
      } else {
        // Instagram wants square-ish photos, so it gets the page's preview photo rather than the wide screenshot.
        const image = input.imageUrl ?? preview?.image;
        if (!image || !/^https:\/\//i.test(image)) {
          throw new Error("Instagram needs a public https image: pass image_url, or give the page an og:image.");
        }
        posted = await postToInstagram(checked.url, input.caption, image);
      }
      console.log(`[social-share] posted ${checked.url} to ${platform} (${style}): ${posted.postId}`);
      results.push({ platform, ok: true, ...posted });
    } catch (err) {
      results.push({ platform, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return results;
}
