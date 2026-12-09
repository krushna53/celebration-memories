"use server";

import { getCurrentAdmin, type CurrentAdmin } from "@/services/admin-auth";
import { checkShareUrl, isScreenshotUrl, postPageToLinkedIn, readPagePreview, takeScreenshot } from "@/services/social-share";
import { deleteSocialConnection, getSocialCredentials } from "@/services/social-connections";

/**
 * Per-user LinkedIn sharing from the dashboard (/admin/linkedin): every
 * signed-in host posts to their OWN LinkedIn profile, with the token they
 * connected (services/social-connections.ts). The user always sees the
 * screenshot and caption first; posting is a separate, explicit action.
 */

type Result<T = undefined> = T extends undefined ? { success: true } | { success: false; error: string } : { success: true; data: T } | { success: false; error: string };

async function currentPoster(): Promise<CurrentAdmin | null> {
  const admin = await getCurrentAdmin();
  return admin && (admin.role === "owner" || admin.role === "client") ? admin : null;
}

export interface SharePreview {
  url: string;
  title: string | null;
  description: string | null;
  screenshotUrl: string | null;
  screenshotError: string | null;
  suggestedCaption: string;
}

function suggestCaption(title: string | null): string {
  const name = title?.replace(/\s*[|–—-]\s*EveryMoment\s*$/i, "").trim();
  return name
    ? `${name} is live!\n\nEverything in one place: the details, the RSVP, and a spot for photos and wishes. Have a look.\n\n#EveryMoment`
    : "Have a look at our page on EveryMoment.\n\n#EveryMoment";
}

/** Takes a screenshot of the page's first screen and drafts a caption. Posts nothing. */
export async function prepareLinkedInShareAction(rawUrl: string): Promise<Result<SharePreview>> {
  if (!(await currentPoster())) return { success: false, error: "Please sign in again." };
  const checked = checkShareUrl(String(rawUrl ?? "").trim());
  if (!checked.ok) return { success: false, error: checked.error };

  let title: string | null = null;
  let description: string | null = null;
  try {
    const p = await readPagePreview(checked.url);
    title = p.title;
    description = p.description;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Couldn't open that page." };
  }

  let screenshotUrl: string | null = null;
  let screenshotError: string | null = null;
  try {
    screenshotUrl = (await takeScreenshot(checked.url)).url;
  } catch (err) {
    screenshotError = err instanceof Error ? err.message : "Couldn't take a screenshot.";
  }

  return { success: true, data: { url: checked.url, title, description, screenshotUrl, screenshotError, suggestedCaption: suggestCaption(title) } };
}

/** Posts to the signed-in user's own LinkedIn profile. */
export async function shareOnLinkedInAction(input: { url: string; caption: string; screenshotUrl: string | null }): Promise<Result<{ postUrl: string | null }>> {
  const admin = await currentPoster();
  if (!admin) return { success: false, error: "Please sign in again." };

  const checked = checkShareUrl(String(input?.url ?? "").trim());
  if (!checked.ok) return { success: false, error: checked.error };
  const caption = String(input?.caption ?? "").trim();
  if (!caption) return { success: false, error: "Write a caption first." };
  if (caption.length > 2800) return { success: false, error: "The caption is too long (max 2800 characters)." };
  const screenshotUrl = input?.screenshotUrl ? String(input.screenshotUrl) : null;
  if (screenshotUrl && !isScreenshotUrl(screenshotUrl)) return { success: false, error: "That screenshot can't be used. Preview the page again." };

  const creds = await getSocialCredentials(admin.id, "linkedin");
  if ("error" in creds) return { success: false, error: creds.error };

  let preview = null;
  try {
    preview = await readPagePreview(checked.url);
  } catch {
    // Only used for the link card title / image alt text.
  }

  try {
    const posted = await postPageToLinkedIn({
      token: creds.token,
      author: `urn:li:person:${creds.memberId}`,
      url: checked.url,
      caption,
      preview,
      screenshotUrl,
    });
    console.log(`[linkedin-share] user ${admin.id} posted ${checked.url}: ${posted.postId}`);
    return { success: true, data: { postUrl: posted.url } };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/HTTP 401/.test(message)) return { success: false, error: "LinkedIn didn't accept your connection. Please reconnect LinkedIn." };
    return { success: false, error: message };
  }
}

export async function disconnectLinkedInAction(): Promise<Result> {
  const admin = await currentPoster();
  if (!admin) return { success: false, error: "Please sign in again." };
  return (await deleteSocialConnection(admin.id, "linkedin")) ? { success: true } : { success: false, error: "Couldn't disconnect. Please try again." };
}
