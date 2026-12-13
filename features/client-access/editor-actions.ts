"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { utcIsoToZonedInputValue, zonedInputValueToUtcIso } from "@/lib/timezone";
import { readWeddingSettings } from "@/features/weddings/settings-data";
import { requireClientEvent } from "./server";
import { ceremonyFields, eventFields } from "./editor-fields";
import { ceremonies, isWeddingCaricature, isWeddingOpeningStyle, PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE, sealMonogramLimit, weddingOptions } from "./wedding-fields";

export interface EditorResult {
  message?: string;
  version?: string;
  saved?: boolean;
}

export async function saveClientEvent(eventId: string, state: EditorResult, form: FormData): Promise<EditorResult> {
  const { event, user } = await requireClientEvent(eventId);
  const version = state.version ?? String(form.get("version") ?? "");
  const fail = (message: string) => ({ version, message });
  if (!Number.isFinite(Date.parse(version))) return fail("The event changed since you opened it. Reload the editor before saving again.");

  const content: Record<string, string | boolean | null> = {};
  for (const field of eventFields) {
    const value = String(form.get(field.key) ?? "").trim();
    if (("required" in field && !value) || value.length > ("multiline" in field ? 3000 : 1000)) {
      return fail(`Check the ${field.label.toLowerCase()} field.`);
    }
    content[field.key] = value || null;
  }

  if (content.mapsUrl) {
    try {
      const url = new URL(String(content.mapsUrl));
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error();
    } catch { return fail("Enter a valid directions URL beginning with https:// or http://."); }
  }

  for (const key of ["startAt", "endAt"] as const) {
    const value = String(form.get(key) ?? "");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return fail("Enter a valid start and end time.");
    const previousValue = utcIsoToZonedInputValue(event[key], event.timezone);
    const iso = value === previousValue ? event[key] : zonedInputValueToUtcIso(value, event.timezone);
    if (utcIsoToZonedInputValue(iso, event.timezone) !== value) return fail("Enter a valid local date and time.");
    content[key] = iso;
  }
  if (Date.parse(String(content.endAt)) < Date.parse(String(content.startAt))) {
    return fail("The end time must be at or after the start time.");
  }
  content.publicRsvpEnabled = form.has("publicRsvpEnabled");
  content.publicMemoriesEnabled = form.has("publicMemoriesEnabled");

  let wedding: Record<string, string> | null = null;
  if (event.templateSlug === PUNJABI_TEMPLATE) {
    const result = readWeddingSettings(form);
    if (result.error || !result.settings) return fail(result.error ?? "Check your wedding settings.");
    wedding = result.settings;
    const openingStyle = form.get("openingStyle");
    if (openingStyle !== null) {
      if (!isWeddingOpeningStyle(openingStyle, event.slug === PUNJABI_DEMO_SLUG)) {
        return fail("Choose a valid invitation opening.");
      }
      const sealMonogram = String(form.get("sealMonogram") ?? "").trim();
      if (sealMonogram.length > sealMonogramLimit) return fail("Shorten the seal monogram.");
      wedding.openingStyle = openingStyle;
      wedding.sealMonogram = sealMonogram;
    }
    const caricature = form.get("coupleCaricature");
    if (caricature !== null) {
      if (event.slug !== PUNJABI_DEMO_SLUG || !isWeddingCaricature(caricature)) {
        return fail("Choose a valid couple artwork option.");
      }
      wedding.coupleCaricature = caricature;
    }
    if (!form.has("ceremonySchedule") && !event.designConfig?.ceremonySchedule) {
      for (const [key, label] of ceremonies) {
        if (!form.has(`${key}Title`)) continue;
        wedding[`${key}Visible`] = String(form.has(`${key}Visible`));
        for (const [suffix] of ceremonyFields) {
          const field = `${key}${suffix}`;
          const text = String(form.get(field) ?? "").trim();
          if (text.length > 2000) return fail(`Shorten the fields for ${label}.`);
          wedding[field] = text;
        }
      }
    }
    if (event.slug === PUNJABI_DEMO_SLUG && form.has("ceremonySchedule")) {
      wedding.weddingRsvp = String(form.has("weddingRsvp"));
      wedding.weddingGallery = String(form.has("weddingGallery"));
    }
    for (const [key] of weddingOptions) wedding[key] = String(form.has(key));
  }

  const { data, error } = await supabaseAdmin().rpc("save_client_event", {
    target_event: event.id, actor: user.id, version, content, wedding,
  });
  if (error) return fail("The event could not be saved. Try again.");
  if (data === "forbidden") return fail("Your editing access has been revoked.");
  if (!data) return fail("The event changed while you were editing. Reload the editor before saving again.");

  revalidatePath("/client-dashboard");
  revalidatePath(`/client-dashboard/events/${event.id}/preview`);
  revalidatePath(`/events/${event.slug}`, "layout");
  return { saved: true, version: data as string, message: "Event changes saved." };
}
