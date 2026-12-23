"use server";

import { revalidatePath } from "next/cache";

import { requireDraftEvent } from "@/features/start/draft-auth";
import { nextWizardStep, wizardStepHref } from "@/features/start/wizard-steps";
import { applyDesign } from "@/features/sacred-garden/lib/apply-design";
import { getEventById } from "@/services/events";
import { requireAdminForEvent } from "@/services/admin-auth";
import { getEventEditWindow, lockedMessage } from "@/services/event-edit-window";
import { createSignedDesignMediaUpload, UploadValidationError } from "@/services/uploads";

/**
 * The Sacred Garden create page (/weddings/websites/create) publishes into
 * an ordinary wizard draft event: the couple's whole form is kept in
 * events.design_config, the names/date/venue go into the event's own
 * columns. This is the wizard's Design step for weddings (app/start/[token]/design)
 * and the dashboard's Wedding design page; the standalone page pays per website
 * instead (guided-actions.ts). As everywhere in the wizard, the draft token is the
 * credential and is re-resolved each call.
 */

type Result<T> = { success: true; data: T } | { success: false; error: string };

const fail = (err: unknown, fallback: string): { success: false; error: string } => ({
  success: false,
  error: err instanceof UploadValidationError || err instanceof Error ? err.message : fallback,
});

/** A signed upload for one picture, video or music file of the design. */
export async function requestWeddingMediaUploadAction(
  token: string,
  kind: "image" | "video" | "audio",
  contentType: string,
  fileSize: number,
): Promise<Result<{ bucket: string; path: string; uploadToken: string; contentType: string; ref: string }>> {
  try {
    const event = await requireDraftEvent(token);
    if (!["image", "video", "audio"].includes(kind)) return { success: false, error: "Unsupported file." };
    const signed = await createSignedDesignMediaUpload({ eventId: event.id, kind, contentType, fileSize });
    return {
      success: true,
      data: { bucket: signed.bucket, path: signed.path, uploadToken: signed.token, contentType: signed.contentType, ref: `media:${signed.bucket}/${signed.path}` },
    };
  } catch (err) {
    return fail(err, "The file could not be uploaded.");
  }
}

/** Saves the design on the draft and returns the wizard step after Design to continue at. */
export async function saveWeddingDesignAction(token: string, form: unknown): Promise<Result<{ href: string }>> {
  try {
    const event = await requireDraftEvent(token);
    const error = await applyDesign(event, form, "wizard");
    if (error) return { success: false, error };
    const goals = Array.from(new Set([...(event.wizardGoals ?? []), "website"]));
    // on to the wizard step after Design (RSVP Form, …)
    return { success: true, data: { href: wizardStepHref(token, nextWizardStep("design", goals, "wedding")?.slug ?? "review") } };
  } catch (err) {
    return fail(err, "Your website could not be saved.");
  }
}

/** Dashboard (/admin/wedding-design): a signed-upload for one file of a live event's design. */
export async function requestEventDesignUploadAction(
  eventId: string,
  kind: "image" | "video" | "audio",
  contentType: string,
  fileSize: number,
): Promise<Result<{ bucket: string; path: string; uploadToken: string; contentType: string; ref: string }>> {
  try {
    const admin = await requireAdminForEvent(eventId);
    if (admin.role !== "owner" && !(await getEventEditWindow(eventId)).open) return { success: false, error: lockedMessage };
    if (!["image", "video", "audio"].includes(kind)) return { success: false, error: "Unsupported file." };
    const signed = await createSignedDesignMediaUpload({ eventId, kind, contentType, fileSize });
    return {
      success: true,
      data: { bucket: signed.bucket, path: signed.path, uploadToken: signed.token, contentType: signed.contentType, ref: `media:${signed.bucket}/${signed.path}` },
    };
  } catch (err) {
    return fail(err, "The file could not be uploaded.");
  }
}

/** Dashboard (/admin/wedding-design): saves the design of an event this admin manages. */
export async function saveEventDesignAction(eventId: string, form: unknown): Promise<Result<{ slug: string }>> {
  try {
    const admin = await requireAdminForEvent(eventId);
    if (admin.role !== "owner" && !(await getEventEditWindow(eventId)).open) return { success: false, error: lockedMessage };
    const event = await getEventById(eventId);
    if (!event) return { success: false, error: "Event not found." };
    const error = await applyDesign(event, form, "live");
    if (error) return { success: false, error };
    const saved = await getEventById(eventId);
    revalidatePath("/admin", "layout");
    revalidatePath(`/events/${saved?.slug ?? event.slug}`);
    return { success: true, data: { slug: saved?.slug ?? event.slug } };
  } catch (err) {
    return fail(err, "Your design could not be saved.");
  }
}
