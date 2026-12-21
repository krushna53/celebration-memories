"use server";

import { revalidatePath } from "next/cache";

import { requireAdminForEvent } from "@/services/admin-auth";
import { contentChangeBlocked } from "@/services/event-edit-window";
import { withoutPlanLimits } from "@/lib/plan-limits";
import { getEventById, updateEvent, type EventUpdateInput } from "@/services/events";
import { snapshotEventSettings } from "@/services/event-snapshots";
import {
  createSignedHighlightReelUpload,
  createSignedShareImageUpload,
  createSignedShareVideoUpload,
} from "@/services/uploads";
import { validateCustomCss } from "@/lib/custom-css";
import { galleryTitlesForCategory } from "@/lib/event-segment";
import { assertTemplateAllowed } from "@/services/template-access";
import { AiCssError, generateCustomCssFromPrompt } from "@/lib/ai-css";
import { countAiCssGenerations, recordAiCssGeneration } from "@/services/ai-css-generations";
import { resolveTimezoneFromAddress } from "@/lib/timezone-lookup";
import type { SectionConfigItem } from "@/lib/section-registry";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type AdminActionResult = { success: true } | { success: false; error: string };

export type SendGuestRemindersResult =
  | { success: true; sent: number; considered: number }
  | { success: false; error: string };

/**
 * "Send reminders now" — an immediate, out-of-band trigger for the same
 * Edge Function pg_cron calls automatically (see migration
 * 0024_guest_reminder_cron.sql). Bypasses the event's
 * guest_reminder_enabled flag on purpose: an admin explicitly asking for
 * a send right now is a clearer signal than the automatic on/off
 * toggle, useful for e.g. testing the feature or catching up guests
 * right before the event.
 */
export async function sendGuestRemindersNowAction(eventId: string): Promise<SendGuestRemindersResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Not authorized." };
  }

  try {
    const { data, error } = await supabaseAdmin().functions.invoke("send-reminder-push", {
      body: { eventId },
    });
    if (error) throw error;
    if (!data?.success) {
      return { success: false, error: data?.error || "Send failed." };
    }
    return { success: true, sent: data.sent ?? 0, considered: data.considered ?? 0 };
  } catch (err) {
    console.error("sendGuestRemindersNowAction failed:", err);
    return { success: false, error: "Could not send reminders — the Web Push integration may not be configured yet." };
  }
}

/** Same shape as sendGuestRemindersNowAction, pointed at the second reminder Edge Function (send-memory-nudge-push) — see its own header comment. */
export async function sendMemoryNudgeNowAction(eventId: string): Promise<SendGuestRemindersResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Not authorized." };
  }

  try {
    const { data, error } = await supabaseAdmin().functions.invoke("send-memory-nudge-push", {
      body: { eventId },
    });
    if (error) throw error;
    if (!data?.success) {
      return { success: false, error: data?.error || "Send failed." };
    }
    return { success: true, sent: data.sent ?? 0, considered: data.considered ?? 0 };
  } catch (err) {
    console.error("sendMemoryNudgeNowAction failed:", err);
    return { success: false, error: "Could not send — the Web Push integration may not be configured yet." };
  }
}

/** Third reminder type — countdown milestones + new-content digests (send-engagement-push). Same shape as the other two manual-send actions. */
export async function sendEngagementPushNowAction(eventId: string): Promise<SendGuestRemindersResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Not authorized." };
  }

  try {
    const { data, error } = await supabaseAdmin().functions.invoke("send-engagement-push", {
      body: { eventId },
    });
    if (error) throw error;
    if (!data?.success) {
      return { success: false, error: data?.error || "Send failed." };
    }
    return { success: true, sent: data.sent ?? 0, considered: (data.broadcasts?.length as number) ?? 0 };
  } catch (err) {
    console.error("sendEngagementPushNowAction failed:", err);
    return { success: false, error: "Could not send — the Web Push integration may not be configured yet." };
  }
}

export type DetectTimezoneResult = { success: true; timezone: string } | { success: false; error: string };

/**
 * Best-effort venue-address -> IANA timezone lookup (see
 * lib/timezone-lookup.ts) for the "Detect" button next to the Timezone
 * field. Doesn't require the caller to already be able to write this
 * event (unlike updateEventAction) — it's a pure lookup with no side
 * effect, the admin still has to hit Save to apply whatever it finds —
 * but does still require a valid admin session so it can't be used as
 * an open geocoding proxy by anyone who finds the endpoint.
 */
export async function detectEventTimezoneAction(eventId: string, address: string): Promise<DetectTimezoneResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  if (!address.trim()) {
    return { success: false, error: "Enter a venue address first." };
  }

  const timezone = await resolveTimezoneFromAddress(address);
  if (!timezone) {
    return { success: false, error: "Couldn't detect a timezone for that address — please choose one manually." };
  }
  return { success: true, timezone };
}

function unauthorized(err: unknown): { success: false; error: string } {
  return { success: false, error: err instanceof Error ? err.message : "Not authorized." };
}

export async function updateEventAction(
  eventId: string,
  input: EventUpdateInput,
): Promise<AdminActionResult> {
  let admin;
  try {
    admin = await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  if (input.customCss) {
    const cssError = validateCustomCss(input.customCss);
    if (cssError) return { success: false, error: cssError };
  }

  // Plan limits are the owner's to set — a client host saving Event
  // Settings must not be able to lift their own storage quota (which now
  // blocks uploads, services/storage-quota.ts) or AI generation caps.
  if (admin.role !== "owner") input = withoutPlanLimits(input);

  try {
    // After the editing window closes, page content is frozen (services/event-edit-window.ts).
    const blocked = await contentChangeBlocked(admin, eventId, input, await getEventById(eventId));
    if (blocked) return { success: false, error: blocked };
    // Best-effort — never let a snapshot failure block the actual save.
    await snapshotEventSettings(eventId, admin.id).catch((err) => console.error("snapshotEventSettings failed:", err));
    // Private templates (TemplateSummary.access) can only be applied by the people they're shared with.
    if (input.templateSlug !== undefined) {
      const current = await getEventById(eventId);
      await assertTemplateAllowed(eventId, input.templateSlug, current?.templateSlug ?? null);
    }
    // While guests vote on the date, start/end are a placeholder owned by the poll (services/date-poll.ts) —
    // the date is set by finalising the poll, not by saving this form with a stale value.
    if (input.startAt !== undefined || input.endAt !== undefined || input.hasEndTime !== undefined) {
      const current = await getEventById(eventId);
      if (current?.datePollOpen) {
        input = { ...input, startAt: undefined, endAt: undefined, hasEndTime: undefined };
      }
    }
    // Moving between family and corporate also swaps the default gallery chapter names (lib/event-segment.ts).
    if (input.category && input.galleryChapterTitles === undefined) {
      const current = await getEventById(eventId);
      if (current && current.category !== input.category) {
        const titles = galleryTitlesForCategory(input.category, current.galleryChapterTitles);
        if (titles !== undefined) input = { ...input, galleryChapterTitles: titles };
      }
    }
    await updateEvent(eventId, input);
    revalidatePath("/admin/event-settings");
    revalidatePath("/admin");
    revalidatePath("/");
    revalidatePath("/invite/[token]", "page");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}

export async function updateSectionConfigAction(
  eventId: string,
  config: SectionConfigItem[],
): Promise<AdminActionResult> {
  let admin;
  try {
    admin = await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  try {
    const blocked = await contentChangeBlocked(admin, eventId, { sectionConfig: config }, await getEventById(eventId));
    if (blocked) return { success: false, error: blocked };
    await snapshotEventSettings(eventId, admin.id).catch((err) => console.error("snapshotEventSettings failed:", err));
    await updateEvent(eventId, { sectionConfig: config });
    revalidatePath("/admin/event-settings");
    revalidatePath("/");
    revalidatePath("/events/[slug]", "page");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}

export async function requestShareImageUploadUrlAction(
  eventId: string,
  fileName: string,
  contentType: string,
  fileSize: number,
) {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : "Not authorized." };
  }

  try {
    const upload = await createSignedShareImageUpload({ eventId, fileName, contentType, fileSize });
    return { success: true as const, data: upload };
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : "Failed." };
  }
}

export async function removeShareImageAction(eventId: string): Promise<AdminActionResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  try {
    await updateEvent(eventId, { shareImagePath: null });
    revalidatePath("/admin/event-settings");
    revalidatePath("/");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}

/** Saves the just-uploaded path as the event's link-preview image. */
export async function confirmShareImageUploadAction(
  eventId: string,
  path: string,
): Promise<AdminActionResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  try {
    await updateEvent(eventId, { shareImagePath: path });
    revalidatePath("/admin/event-settings");
    revalidatePath("/");
    revalidatePath("/invite/[token]", "page");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}

export async function requestShareVideoUploadUrlAction(
  eventId: string,
  fileName: string,
  contentType: string,
  fileSize: number,
) {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : "Not authorized." };
  }

  try {
    const upload = await createSignedShareVideoUpload({ eventId, fileName, contentType, fileSize });
    return { success: true as const, data: upload };
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : "Failed." };
  }
}

export async function removeShareVideoAction(eventId: string): Promise<AdminActionResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  try {
    await updateEvent(eventId, { shareVideoPath: null });
    revalidatePath("/admin/event-settings");
    revalidatePath("/");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}

/** Saves the just-uploaded path as the event's link-preview video (og:video — Telegram only, see lib/event-metadata.ts). */
export async function confirmShareVideoUploadAction(
  eventId: string,
  path: string,
): Promise<AdminActionResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  try {
    await updateEvent(eventId, { shareVideoPath: path });
    revalidatePath("/admin/event-settings");
    revalidatePath("/");
    revalidatePath("/invite/[token]", "page");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}

export async function requestHighlightReelUploadUrlAction(
  eventId: string,
  fileName: string,
  contentType: string,
  fileSize: number,
) {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : "Not authorized." };
  }

  try {
    const upload = await createSignedHighlightReelUpload({ eventId, fileName, contentType, fileSize });
    return { success: true as const, data: upload };
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : "Failed." };
  }
}

/** Saves the just-uploaded path as the event's Big Screen Display highlight reel. */
export async function confirmHighlightReelUploadAction(
  eventId: string,
  path: string,
): Promise<AdminActionResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  try {
    await updateEvent(eventId, { highlightReelPath: path });
    revalidatePath("/admin/event-settings");
    revalidatePath("/events/[slug]/display", "page");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}

export async function removeHighlightReelAction(eventId: string): Promise<AdminActionResult> {
  try {
    await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  try {
    await updateEvent(eventId, { highlightReelPath: null });
    revalidatePath("/admin/event-settings");
    revalidatePath("/events/[slug]/display", "page");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed." };
  }
}

export type GenerateCustomCssResult =
  | { success: true; css: string; remaining: number | null }
  | { success: false; error: string };

/**
 * Available to both owner and client roles — but client accounts are
 * capped per event (events.ai_css_generation_limit, default 20; owner
 * is exempt), same shape as AI Image's quota. This only RETURNS the
 * generated CSS for the admin to review in the textarea — it does not
 * save it. Saving still goes through updateEventAction (and its own
 * validateCustomCss check) when the admin clicks "Save Changes", so
 * nothing generated here reaches the public page without an explicit
 * save.
 */
export async function generateCustomCssAction(
  eventId: string,
  prompt: string,
): Promise<GenerateCustomCssResult> {
  let admin;
  try {
    admin = await requireAdminForEvent(eventId);
  } catch (err) {
    return unauthorized(err);
  }

  if (!prompt.trim()) {
    return { success: false, error: "Please describe the style change you want." };
  }

  let remaining: number | null = null;

  // Looked up by the eventId the caller passed (this event, not
  // necessarily the flagship EVENT_SLUG one) — a client admin could be
  // scoped to any event created through the wizard. This used to always
  // check/describe the flagship event regardless of which event the
  // client was actually working on — same class of bug as the
  // slideshow quota fix in features/admin/slideshow/actions.ts, just
  // for AI CSS's quota *and* prompt context (honoree/tagline/category)
  // instead of a render quota.
  const event = await getEventById(eventId);

  if (admin.role === "client") {
    const limit = event?.aiCssGenerationLimit ?? 20;
    const used = await countAiCssGenerations(eventId);

    if (used >= limit) {
      return {
        success: false,
        error: `You've reached the AI CSS generation limit for this event (${limit}). Contact your site admin to raise it.`,
      };
    }
    remaining = limit - used - 1;
  }

  try {
    const css = await generateCustomCssFromPrompt({
      prompt: prompt.trim(),
      honoreeName: event?.honoreeName ?? "the honoree",
      eventTitle: event?.eventTitle ?? "celebration",
      category: event?.category ?? "birthday",
    });

    await recordAiCssGeneration({ eventId, adminId: admin.id, prompt: prompt.trim() });
    return { success: true, css, remaining };
  } catch (err) {
    if (err instanceof AiCssError) {
      return { success: false, error: err.message };
    }
    console.error("generateCustomCssAction failed:", err);
    return { success: false, error: "Something went wrong generating CSS. Please try again." };
  }
}
