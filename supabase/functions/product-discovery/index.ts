// Weekly scan of EveryMoment's own public pages (Monday 6:00 AM IST, pg_cron: 20261228100000_marketing_manager.sql).
// Reads the sitemap, records what is new, changed or gone, and saves the discovery report. Free: no AI calls.
// Deploy with verify_jwt off; callers prove themselves with the x-cron-secret kept in marketing_automation_settings.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { scanSite } from "./scan.ts";

const ORIGIN = "https://everymoment.in";
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (request) => {
  if (request.method !== "POST") return reply({ error: "POST only" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: settings, error: settingsError } = await db.from("marketing_automation_settings").select("cron_secret").single();
  if (settingsError) return reply({ error: "Settings unavailable" }, 500);
  if (request.headers.get("x-cron-secret") !== settings.cron_secret) return reply({ error: "Not allowed" }, 401);

  try {
    const pages = await scanSite(ORIGIN, async (url) => {
      const response = await fetch(url, { headers: { "User-Agent": "EveryMomentProductDiscovery/1.0" }, signal: AbortSignal.timeout(20_000) });
      return { status: response.status, body: await response.text() };
    });
    const { data, error } = await db.rpc("marketing_record_scan", { pages });
    if (error) throw new Error(error.message);
    return reply(data);
  } catch (error) {
    console.error("product-discovery failed:", error);
    return reply({ error: error instanceof Error ? error.message : "Scan failed" }, 500);
  }
});
