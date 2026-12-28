"use server";

import { revalidatePath } from "next/cache";
import { addSeal } from "@/features/sacred-garden/lib/envelope-video-service.mjs";
import { envelopeStores } from "@/features/sacred-garden/lib/stores.mjs";
import { requireOwner } from "@/services/admin-auth";
import {
  clearWeddingNameChange, extendEventEditing, freezeEventEditing, saveEditWindowSettings, setEventFreeUntil, type EditWindowSettings,
} from "@/services/event-edit-window";

type Result = { success: true } | { success: false; error: string };
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

async function ownerOnly(work: () => Promise<unknown>, failure: string): Promise<Result> {
  try {
    await requireOwner();
    await work();
    revalidatePath("/admin/editing");
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : failure };
  }
}

export async function extendEventEditingAction(eventId: string, days: number): Promise<Result> {
  if (!Number.isInteger(days) || days < 1 || days > 365) return { success: false, error: "Choose 1–365 days." };
  return ownerOnly(() => extendEventEditing(eventId, days), "Could not extend editing.");
}

export async function setEventFreeUntilAction(eventId: string, date: string): Promise<Result> {
  if (!datePattern.test(date)) return { success: false, error: "Pick a date." };
  return ownerOnly(() => setEventFreeUntil(eventId, date), "Could not save the date.");
}

export async function freezeEventEditingAction(eventId: string): Promise<Result> {
  return ownerOnly(() => freezeEventEditing(eventId), "Could not freeze editing.");
}

export async function clearWeddingNameChangeAction(eventId: string): Promise<Result> {
  return ownerOnly(() => clearWeddingNameChange(eventId), "Could not update the event.");
}

/** One more wax seal (a paid Grok image, about ₹7) for a couple who used the ones in their website's price. */
export async function addWebsiteSealAction(eventId: string): Promise<Result> {
  if (!/^[\da-f-]{36}$/i.test(eventId)) return { success: false, error: "Unknown website." };
  return ownerOnly(async () => addSeal((await envelopeStores()).store, eventId), "Could not add a seal.");
}

export async function saveEditWindowSettingsAction(settings: EditWindowSettings): Promise<Result> {
  const days = [settings.defaultDays, settings.unlockDays];
  if (days.some((value) => !Number.isInteger(value) || value < 1 || value > 365)) return { success: false, error: "Choose 1–365 days." };
  const { freeFrom, freeUntil } = settings;
  if (Boolean(freeFrom) !== Boolean(freeUntil)) return { success: false, error: "Set both dates of the free period, or neither." };
  if (freeFrom && freeUntil && (!datePattern.test(freeFrom) || !datePattern.test(freeUntil) || freeFrom > freeUntil)) {
    return { success: false, error: "The free period must start on or before its end date." };
  }
  return ownerOnly(() => saveEditWindowSettings({ ...settings, freeFrom: freeFrom || null, freeUntil: freeUntil || null }), "Could not save the settings.");
}
