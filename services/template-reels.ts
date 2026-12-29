import "server-only";

import { createHash } from "node:crypto";

import { weddingPreviewCatalog, weddingWebsiteCatalog } from "@/features/weddings/preview-catalog";
import { weddingPreviewSample } from "@/features/weddings/preview-samples";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { ReelDesign, TemplateReel, TemplateReelDashboard, TemplateReelSettings, TemplateReelVersion } from "@/types/template-reels";

const BUCKET = "template-reels";
const LINK_SECONDS = 2 * 60 * 60;
/** Buffer copies the video when Claude uploads it, so the link only has to live that long. */
const BUFFER_LINK_SECONDS = 24 * 60 * 60;

export interface ReelDesignItem {
  template_id: string;
  name: string;
  preview_path: string;
  config: TemplateReelVersion["config"];
  config_hash: string;
}

const first = (name: string) => name.split(" ")[0]!;
const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Every wedding design on the site, read from the live catalogue. Read only: reels never write to a design. */
export function reelDesigns(): ReelDesignItem[] {
  const invitations = weddingPreviewCatalog.map((design) => {
    const sample = weddingPreviewSample(design.slug);
    return {
      template_id: design.slug, name: design.label, preview_path: `/weddings/designs/${design.slug}`,
      // Designs without their own sample show the Punjabi demo wedding.
      config: { ...design, bride: first(sample.bride ?? "Simran Kaur"), groom: first(sample.groom ?? "Arjun Singh"), image: `/punjabi-wedding/${design.cardImage ?? design.image}`, sample },
    };
  });
  const websites = weddingWebsiteCatalog.map((design) => {
    const [one = "", two = ""] = design.href.split("/").pop()!.replace(/^wedding-/, "").split("-");
    return { template_id: design.slug, name: design.label, preview_path: design.href, config: { ...design, bride: title(one), groom: title(two) } };
  });
  return [...websites, ...invitations].map((item) => ({ ...item, config_hash: createHash("sha256").update(JSON.stringify(item)).digest("hex") }));
}

/** Calls one public.template_reels_* function. Its own "raise exception" messages are safe to show; other errors are not. */
export async function templateReelsRpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabaseAdmin().rpc(name, args);
  if (!error) return data;
  if (error.code === "P0001") throw new Error(error.message);
  if (error.code === "23505") throw new Error("The same caption is already used by another post. Change it a little.");
  if (error.code === "23514") throw new Error("That was refused by a content rule. Check the caption and hashtags.");
  console.error(`[template-reels] ${name} failed`, error.code, error.message);
  throw new Error("The reel could not be saved.");
}

export async function saveReelSettings(settings: TemplateReelSettings): Promise<void> {
  const { error } = await supabaseAdmin().from("template_reel_settings").update({ ...settings, updated_at: new Date().toISOString() }).eq("id", true);
  if (error) throw new Error("The settings could not be saved.");
}

/** Words only. The video never changes, and a scheduled post is edited in the Marketing Manager. */
export async function saveReelWords(id: string, caption: string, hashtags: string[]): Promise<void> {
  const { data, error } = await supabaseAdmin().from("template_reels").update({ caption, hashtags }).eq("id", id).in("status", ["review", "approved"]).select("id");
  if (error || !data.length) throw new Error("The caption could not be saved.");
}

type Row<T> = Omit<T, "video_url" | "cover_url" | "spent_inr" | "post" | "shots">;
interface ReelRow extends Row<TemplateReel> {
  video_path: string | null;
  cover_path: string | null;
  shots: { id: string; label: string; layout: "desktop" | "mobile"; path: string }[];
  spend: { cost_inr: number }[];
  post: { status: string; scheduled_at: string; last_error: string | null; buffer: { external_url: string | null } | null } | null;
}

export async function getTemplateReel(id: string): Promise<(Pick<TemplateReel, "id" | "status" | "storyboard" | "caption" | "hashtags" | "style"> & { shots: { id: string }[]; version: TemplateReelVersion }) | null> {
  const { data } = await supabaseAdmin().from("template_reels").select("id, status, storyboard, caption, hashtags, style, shots, version:template_reel_versions(*)").eq("id", id).maybeSingle();
  return data as never;
}

/** A fresh link to an approved reel's video, for handing it to Buffer. */
export async function reelVideoLink(id: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("template_reels").select("video_path").eq("id", id).eq("status", "scheduled").maybeSingle();
  if (!data?.video_path) return null;
  const { data: link } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(data.video_path, BUFFER_LINK_SECONDS);
  return link?.signedUrl ?? null;
}

const missing = (code?: string) => code === "PGRST205" || code === "PGRST200" || code === "42P01";

/** Null until the migration has been applied. */
export async function getTemplateReelDashboard(): Promise<TemplateReelDashboard | null> {
  const db = supabaseAdmin();
  const settings = await db.from("template_reel_settings").select("*").single();
  if (missing(settings.error?.code)) return null;
  const month = await db.rpc("template_reels_month");
  const [versions, reels, made, spend, marketing] = await Promise.all([
    db.from("template_reel_versions").select("*").order("created_at", { ascending: false }),
    db.from("template_reels")
      .select("*, spend:template_reel_spend(cost_inr), post:reels_publishing_calendar(status, scheduled_at, last_error, buffer:reels_buffer_posts(external_url))")
      .order("created_at", { ascending: false }).limit(300),
    db.from("template_reels").select("id", { count: "exact", head: true }).gte("created_at", month.data as string),
    db.from("template_reel_spend").select("cost_inr").gte("created_at", month.data as string),
    db.from("marketing_automation_settings").select("enabled, inr_per_usd").single(),
  ]);
  const error = settings.error ?? month.error ?? versions.error ?? reels.error ?? made.error ?? spend.error ?? marketing.error;
  if (error) throw new Error(`Failed to load template reels: ${error.message}`);

  const rows = (reels.data ?? []) as unknown as ReelRow[];
  const paths = rows.flatMap((reel) => [reel.video_path, reel.cover_path, ...reel.shots.map((shot) => shot.path)]).filter((path): path is string => Boolean(path));
  const links = new Map<string, string>();
  for (let at = 0; at < paths.length; at += 500) {
    const { data } = await db.storage.from(BUCKET).createSignedUrls(paths.slice(at, at + 500), LINK_SECONDS);
    for (const link of data ?? []) if (link.path && link.signedUrl) links.set(link.path, link.signedUrl);
  }
  const link = (path: string | null) => (path ? links.get(path) ?? null : null);
  const total = (list: { cost_inr: number }[] | null) => (list ?? []).reduce((sum, item) => sum + Number(item.cost_inr), 0);

  const saved = (versions.data ?? []) as TemplateReelVersion[];
  const designs = reelDesigns().map(({ template_id, name, preview_path, config, config_hash }): ReelDesign => {
    const last = saved.filter((version) => version.template_id === template_id).sort((a, b) => b.version - a.version)[0];
    return { template_id, name, preview_path, image: config.image, state: !last ? "new" : last.config_hash === config_hash ? "current" : "changed" };
  });
  const { monthly_budget_inr, ...rest } = settings.data;
  return {
    settings: { ...rest, monthly_budget_inr: Number(monthly_budget_inr) } as TemplateReelSettings,
    designs,
    versions: saved,
    reels: rows.map(({ video_path, cover_path, shots, spend: costs, post, ...reel }) => ({
      ...reel,
      video_url: link(video_path), cover_url: link(cover_path), spent_inr: total(costs),
      shots: shots.map(({ path, ...shot }) => ({ ...shot, url: link(path) })),
      post: post && { status: post.status, scheduled_at: post.scheduled_at, last_error: post.last_error, external_url: post.buffer?.external_url ?? null },
    })),
    month: { reels: made.count ?? 0, spent_inr: total(spend.data) },
    inr_per_usd: Number(marketing.data!.inr_per_usd),
    marketing_on: Boolean(marketing.data!.enabled),
  };
}
