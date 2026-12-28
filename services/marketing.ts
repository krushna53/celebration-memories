import "server-only";

import { MarketingToolError } from "@/lib/marketing/mcp";
import { pageText } from "@/lib/marketing/page-text";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { MarketingDashboard, MarketingSettings } from "@/types/marketing";

/** Calls one public.marketing_* function. Its own "raise exception" and check messages are safe to show; other errors are not. */
export async function marketingRpc(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const { data, error } = await supabaseAdmin().rpc(name, args);
  if (!error) return data;
  if (error.code === "P0001") throw new MarketingToolError(error.message);
  if (error.code === "23505") throw new MarketingToolError("That is a duplicate of a post or record that already exists.");
  if (error.code === "23514") throw new MarketingToolError(`Refused by a content rule: ${error.message.match(/constraint "([^"]+)"/)?.[1] ?? "check"}.`);
  console.error(`[marketing] ${name} failed`, error.code, error.message);
  throw new Error("The marketing data could not be saved or loaded.");
}

/** Null until the migration has been applied. */
export async function getMarketingDashboard(): Promise<MarketingDashboard | null> {
  const { data, error } = await supabaseAdmin().rpc("marketing_dashboard");
  if (error?.code === "PGRST202" || error?.code === "42883") return null;
  if (error) throw new Error(`Failed to load marketing: ${error.message}`);
  return data as MarketingDashboard;
}

export async function saveMarketingSettings(settings: MarketingSettings): Promise<void> {
  const { error } = await supabaseAdmin().from("marketing_automation_settings").update({ ...settings, updated_at: new Date().toISOString() }).eq("id", true);
  if (error) throw new Error("The settings could not be saved.");
}

/** Only ever fetches our own site: callers pass URLs already limited to https://everymoment.in. */
export async function quoteIsLive(url: string, quote: string): Promise<boolean> {
  const target = new URL(url);
  if (target.origin !== "https://everymoment.in") return false;
  const response = await fetch(target, { redirect: "error", signal: AbortSignal.timeout(8000), cache: "no-store" }).catch(() => null);
  if (!response?.ok) return false;
  return pageText(await response.text()).includes(pageText(quote));
}
