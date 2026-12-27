"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isMeetLink } from "@/lib/consultations";
import { requireOwner } from "@/services/admin-auth";
import { closeConsultation, ConsultationError, rescheduleConsultation, saveConsultationSettings } from "@/services/consultations";

export type ActionResult = { success: true } | { success: false; error: string };

const meetLink = z.string().trim().transform((v) => v.split("?")[0]!.replace(/\/$/, "") || null)
  .refine((v) => v === null || isMeetLink(v), "Use a Google Meet link like https://meet.google.com/abc-defg-hij.");

const settingsSchema = z.object({
  meetLink,
  days: z.array(z.number().int().min(0).max(6)).min(1, "Choose at least one day.").transform((days) => [...new Set(days)].sort()),
  startHour: z.number().int().min(0).max(23),
  endHour: z.number().int().min(1).max(24),
  blockedDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date.")).max(200),
  paused: z.boolean(),
}).refine((s) => s.endHour >= s.startHour + 2, "Leave at least two hours between the start and the end.");

const rescheduleSchema = z.object({
  id: z.string().uuid(),
  // Typed as India time.
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time.").transform((v) => `${v}:00+05:30`)
    .refine((v) => Date.parse(v) > Date.now(), "Pick a time in the future."),
  meetLink,
});

async function ownerOnly<S extends z.ZodTypeAny>(schema: S, input: unknown, work: (value: z.output<S>) => Promise<void>): Promise<ActionResult> {
  try {
    await requireOwner();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
    await work(parsed.data);
    revalidatePath("/admin/consultations");
    return { success: true };
  } catch (err) {
    if (err instanceof ConsultationError) return { success: false, error: err.message };
    console.error("[consultations] owner action failed", err instanceof Error ? err.message : err);
    return { success: false, error: "Couldn't save that. Please try again." };
  }
}

export async function saveConsultationSettingsAction(input: z.input<typeof settingsSchema>): Promise<ActionResult> {
  return ownerOnly(settingsSchema, input, saveConsultationSettings);
}

export async function rescheduleConsultationAction(input: z.input<typeof rescheduleSchema>): Promise<ActionResult> {
  return ownerOnly(rescheduleSchema, input, (v) => rescheduleConsultation(v.id, v.startsAt, v.meetLink));
}

export async function closeConsultationAction(id: string, status: "completed" | "cancelled"): Promise<ActionResult> {
  return ownerOnly(z.object({ id: z.string().uuid(), status: z.enum(["completed", "cancelled"]) }), { id, status }, (v) => closeConsultation(v.id, v.status));
}
