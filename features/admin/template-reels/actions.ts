"use server";

import { revalidatePath } from "next/cache";

import { REEL_PROVIDERS } from "@/lib/template-reels/providers";
import { reelCaption, storyboardProblem } from "@/lib/template-reels/storyboard";
import { requireOwner } from "@/services/admin-auth";
import { quoteIsLive } from "@/services/marketing";
import { getTemplateReel, reelDesigns, saveReelSettings, saveReelWords, templateReelsRpc } from "@/services/template-reels";
import type { Storyboard, TemplateReelSettings } from "@/types/template-reels";

type Result = { success: true } | { success: false; error: string };
const GALLERY = "https://everymoment.in/weddings/designs";

async function ownerOnly(work: (adminId: string) => Promise<unknown>): Promise<Result> {
  try {
    const admin = await requireOwner();
    await work(admin.id);
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Something went wrong." };
  } finally {
    revalidatePath("/admin/template-reels");
  }
}

/** Saves a version of the design as it is today and queues its laptop and phone reels. `force`: again, though its details are unchanged. */
export async function approveDesignAction(templateId: string, force: boolean): Promise<Result> {
  return ownerOnly(async (adminId) => {
    const item = reelDesigns().find((design) => design.template_id === templateId);
    if (!item) throw new Error("That design is no longer in the catalogue.");
    await templateReelsRpc("template_reels_approve_design", { item, admin_id: adminId, force: Boolean(force) });
  });
}

/** A new take. Without a storyboard the whole reel is planned again, with another photo, hook and ending. */
export async function newTakeAction(id: string, storyboard: Storyboard | null): Promise<Result> {
  return ownerOnly(async () => {
    const reel = await getTemplateReel(id);
    if (!reel) throw new Error("That reel no longer exists.");
    if (!storyboard) return templateReelsRpc("template_reels_new_take", { source: id, new_storyboard: null, new_caption: "", new_hashtags: [] });
    if (!reel.storyboard || storyboard.style !== reel.style) throw new Error("This reel can't be edited yet.");
    const problem = storyboardProblem(storyboard);
    if (problem) throw new Error(problem);
    const known = new Set(reel.shots.map((shot) => shot.id));
    if (storyboard.scenes.some((scene) => scene.beats?.some((beat) => !known.has(beat.section)))) throw new Error("Choose sections this design has.");
    // A caption nobody changed follows the new hook; the owner's own words stay.
    const untouched = reel.caption === reelCaption(reel.version.name, reel.storyboard);
    await templateReelsRpc("template_reels_new_take", { source: id, new_storyboard: storyboard, new_caption: untouched ? "" : reel.caption, new_hashtags: reel.hashtags });
  });
}

const tags = (text: string) => [...new Set(text.split(/\s+/).filter(Boolean).map((tag) => (tag.startsWith("#") ? tag : `#${tag}`)))];
function words(caption: string, hashtags: string) {
  const list = tags(hashtags);
  if (caption.trim().length < 20 || caption.length > 2000) throw new Error("Write a caption of 20 to 2,000 characters.");
  if (/krushna/i.test(caption)) throw new Error("Leave Krushna Web Works out of EveryMoment posts.");
  if (list.length > 30 || list.some((tag) => !/^#[\p{L}\p{M}\p{N}_]+$/u.test(tag))) throw new Error("Use up to 30 hashtags, letters and numbers only.");
  return { caption: caption.trim(), hashtags: list };
}

export async function saveReelWordsAction(id: string, caption: string, hashtags: string): Promise<Result> {
  return ownerOnly(async () => {
    const next = words(caption, hashtags);
    await saveReelWords(id, next.caption, next.hashtags);
  });
}

export async function approveReelAction(id: string, watched: boolean): Promise<Result> {
  if (!watched) return { success: false, error: "Watch the video first, then tick the box." };
  return ownerOnly((adminId) => templateReelsRpc("template_reels_approve", { target: id, admin_id: adminId }));
}

export async function rejectReelAction(id: string, note: string): Promise<Result> {
  return ownerOnly(() => templateReelsRpc("template_reels_reject", { target: id, note: note.slice(0, 500) }));
}

export async function retryReelAction(id: string): Promise<Result> {
  return ownerOnly(() => templateReelsRpc("template_reels_retry", { target: id }));
}

/** Hands an approved reel to the Marketing Manager as an approved Instagram post for this time (India). */
export async function scheduleReelAction(id: string, time: string): Promise<Result> {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time)) return { success: false, error: "Choose a date and time." };
  return ownerOnly(async (adminId) => {
    const reel = await getTemplateReel(id);
    if (!reel?.storyboard) throw new Error("That reel no longer exists.");
    const { name, template_id, version } = reel.version;
    if (!(await quoteIsLive(GALLERY, name))) throw new Error(`${name} isn't on the live designs page right now, so it can't be promoted.`);
    const board = reel.storyboard;
    await templateReelsRpc("template_reels_schedule", {
      target: id, admin_id: adminId,
      item: {
        title: `${name}: ${reel.style} reel`, angle: `${name} v${version} on a ${reel.style}: ${board.hook}`.slice(0, 200), language: board.language, hook: board.hook,
        script: board.scenes.flatMap((scene) => scene.beats?.map((beat) => beat.line) ?? [scene.line]),
        caption: reel.caption, hashtags: reel.hashtags, scheduled_at: `${time}:00+05:30`,
        destination_url: `${GALLERY}?utm_source=instagram&utm_medium=social&utm_campaign=template-reel-${template_id}`,
        claims: [{ claim: `${name} is a wedding design on EveryMoment.`, url: GALLERY, quote: name }],
      },
    });
  });
}

export async function saveReelSettingsAction(form: TemplateReelSettings): Promise<Result> {
  const { provider, quality, seconds, language, voice, monthly_reel_limit: limit, monthly_budget_inr: budget } = form;
  const models = provider === "photo" ? null : REEL_PROVIDERS[provider]?.models;
  if (models === undefined || !["720p", "1080p"].includes(quality) || !["English", "Hinglish"].includes(language) || !["none", "openai", "elevenlabs"].includes(voice)) return { success: false, error: "Choose from the options shown." };
  if (!(Number.isInteger(seconds) && seconds >= 15 && seconds <= 25)) return { success: false, error: "Reels are 15 to 25 seconds long." };
  if (!(Number.isInteger(limit) && limit >= 0 && limit <= 500)) return { success: false, error: "The monthly limit must be between 0 and 500 reels." };
  if (!(budget >= 0 && budget <= 100000)) return { success: false, error: "The monthly budget must be between ₹0 and ₹1,00,000." };
  const model = models ? (form.model && Object.hasOwn(models, form.model) ? form.model : Object.keys(models)[0]!) : null;
  const voiceId = form.voice_id?.trim() || null;
  if (voiceId && !/^[A-Za-z0-9_-]{2,100}$/.test(voiceId)) return { success: false, error: "That voice ID doesn't look right." };
  return ownerOnly(() => saveReelSettings({ provider, model, quality, seconds, language, voice, voice_id: voice === "none" ? null : voiceId, monthly_reel_limit: limit, monthly_budget_inr: budget }));
}
