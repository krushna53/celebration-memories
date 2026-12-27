// Pure page-reading logic for the weekly scan (no Deno APIs, so tests/marketing-manager.cjs can run it).

export interface PageFacts {
  key: string;
  url: string;
  /** HTTP status; 0 when the page didn't answer. */
  status: number;
  hash: string;
  name: string;
  description: string;
  priority: number;
  evidence: { title?: string; h1?: string[]; h2?: string[]; prices?: string[] };
}

/** Customers' own events are never marketing material, and legal pages aren't worth a post. */
const SKIPPED = [/^\/events\/.+/, /^\/wedding\/(?!webpages(\/|$)).+/, /^\/life-story\//, /^\/listing\//, /^\/(privacy|terms|refund-policy|shipping-policy|contact)$/];

export function pageKey(url: string): string {
  return new URL(url).pathname.replace(/\/+$/, "") || "/";
}

export function pagesFromSitemap(xml: string, origin: string): string[] {
  const urls = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((match) => decode(match[1] ?? ""));
  const byKey = new Map<string, string>();
  for (const url of urls) {
    if (!URL.canParse(url) || new URL(url).origin !== origin) continue;
    const key = pageKey(url);
    if (!SKIPPED.some((pattern) => pattern.test(key))) byKey.set(key, url);
  }
  return [...byKey.values()];
}

/** 0–100: how useful a post about this page would be. */
export function priorityFor(key: string): number {
  if (/^\/(weddings\/designs|wedding-invitation-website)$/.test(key)) return 95;
  if (key.startsWith("/wedding/webpages/")) return 20;
  if (/^\/(about|faq|guide|roles|events|templates\/submit)$/.test(key)) return 15;
  if (/wedding|invitation|rsvp|designs|website/.test(key)) return 85;
  if (/^\/(discover|business)/.test(key)) return 30;
  return 60;
}

function decode(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]+));/gi, (all, hex, dec, name) => {
    if (name) return named[String(name).toLowerCase()] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

const clean = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const all = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi"))].map((m) => clean(m[1] ?? "")).filter(Boolean);

/**
 * Title, description, headings and prices only: the parts whose change is worth announcing. Whole-page text
 * would call every page "updated" whenever the shared menu or footer changes.
 */
export async function readPage(url: string, status: number, source: string): Promise<PageFacts> {
  const key = pageKey(url);
  if (status !== 200) return { key, url, status, hash: "", name: key, description: "", priority: 0, evidence: {} };
  const html = source.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ");
  const title = all(html, "title")[0] ?? key;
  const metaTag = html.match(/<meta\b[^>]*\bname=["']description["'][^>]*>/i)?.[0] ?? "";
  const description = decode(metaTag.match(/\bcontent=(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean) ?? "");
  const h1 = all(html, "h1");
  const h2 = all(html, "h2").slice(0, 40);
  const prices = [...new Set(clean(html).match(/₹\s?[\d,]+/g) ?? [])].map((price) => price.replace(/\s/g, "")).sort();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([title, description, h1, h2, prices])));
  const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return { key, url, status, hash, name: h1[0] ?? title, description, priority: priorityFor(key), evidence: { title, h1, h2, prices } };
}

/** A few pages at a time, so the scan never loads the live site heavily. */
export async function scanSite(origin: string, get: (url: string) => Promise<{ status: number; body: string }>, parallel = 5): Promise<PageFacts[]> {
  const sitemap = await get(`${origin}/sitemap.xml`);
  if (sitemap.status !== 200) throw new Error(`The sitemap answered ${sitemap.status}.`);
  const queue = pagesFromSitemap(sitemap.body, origin);
  if (!queue.length) throw new Error("The sitemap lists no pages.");
  const facts: PageFacts[] = [];
  await Promise.all(Array.from({ length: parallel }, async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const page = await get(url).catch(() => ({ status: 0, body: "" }));
      facts.push(await readPage(url, page.status, page.body));
    }
  }));
  return facts;
}
