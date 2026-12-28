"use server";

import { revalidatePath } from "next/cache";

import { requireOwner } from "@/services/admin-auth";
import { marketingRpc, saveMarketingSettings } from "@/services/marketing";
import type { MarketingSettings } from "@/types/marketing";

type Result = { success: true } | { success: false; error: string };
export interface PostToApprove {
  id: string;
  /** What the owner saw. The database refuses if the post has changed since. */
  fingerprint: string;
}

async function ownerOnly(work: (adminId: string) => Promise<unknown>): Promise<Result> {
  try {
    const admin = await requireOwner();
    await work(admin.id);
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Something went wrong." };
  } finally {
    revalidatePath("/admin/marketing");
  }
}

/** Gate 2. Each post is approved on its own, so one problem doesn't block the rest of a batch. */
export async function approvePublishingAction(posts: PostToApprove[]): Promise<Result> {
  if (!posts.length || posts.length > 50) return { success: false, error: "Choose the posts to approve." };
  return ownerOnly(async (adminId) => {
    const problems: string[] = [];
    for (const post of posts) {
      await marketingRpc("marketing_approve_publishing", { target: post.id, admin_id: adminId, expected: post.fingerprint })
        .catch((error: Error) => problems.push(error.message));
    }
    if (problems.length) throw new Error(`${posts.length - problems.length} approved, ${problems.length} not: ${[...new Set(problems)].join(" ")}`);
  });
}

/** Gate 1: lets paid production start, up to the estimated amount. */
export async function approveProductionAction(post: PostToApprove): Promise<Result> {
  return ownerOnly((adminId) => marketingRpc("marketing_approve_production", { target: post.id, admin_id: adminId, expected: post.fingerprint }));
}

export async function rejectMarketingPostAction(id: string, note: string): Promise<Result> {
  return ownerOnly(() => marketingRpc("marketing_reject_post", { target: id, note: note.slice(0, 500) }));
}

export async function editMarketingPostAction(id: string, edit: { caption: string; hashtags: string; time: string }): Promise<Result> {
  // datetime-local value, always India time here.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(edit.time)) return { success: false, error: "Choose a date and time." };
  const hashtags = edit.hashtags.split(/\s+/).filter(Boolean).map((tag) => (tag.startsWith("#") ? tag : `#${tag}`));
  return ownerOnly(() => marketingRpc("marketing_edit_post", { target: id, new_caption: edit.caption.trim(), new_hashtags: hashtags, new_time: `${edit.time}:00+05:30` }));
}

export async function saveMarketingSettingsAction(settings: MarketingSettings): Promise<Result> {
  const { enabled, monthly_budget_inr: budget, inr_per_usd: rate, instagram_per_week: instagram, linkedin_per_week: linkedin } = settings;
  if (!(budget >= 0 && budget <= 100000)) return { success: false, error: "The monthly budget must be between ₹0 and ₹1,00,000." };
  if (!(rate >= 50 && rate <= 200)) return { success: false, error: "Enter how many rupees one US dollar costs." };
  if (![instagram, linkedin].every((count) => Number.isInteger(count) && count >= 0 && count <= 14)) return { success: false, error: "Choose 0–14 posts a week." };
  return ownerOnly(() => saveMarketingSettings({
    enabled: Boolean(enabled), monthly_budget_inr: budget, inr_per_usd: rate, instagram_per_week: instagram, linkedin_per_week: linkedin,
    content_focus: settings.content_focus?.trim().slice(0, 1000) || null,
  }));
}
