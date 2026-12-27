"use server";

import { leftOutOfPosts } from "@/lib/mailer/privacy";
import type { MailerData } from "@/types/mailer";
import type { CampaignSocialPost, SocialAccountView, SocialPost, SocialProvider, SocialSettings } from "@/lib/mailer/social";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getMailerMode } from "@/lib/mailer/mode";
import { MailerError } from "@/features/mailer/repository/types";
import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { mailerTenantDoc } from "@/services/mailer-firestore";
import {
  clearInstagramConfig,
  clearLinkedInConfig,
  connectInstagramWithToken,
  disconnectSocial,
  isSocialProvider,
  listSocialAccounts,
  loadInstagramConfig,
  loadLinkedInConfig,
  saveInstagramConfig,
  saveLinkedInConfig,
  type InstagramConfigView,
  type LinkedInConfigView,
} from "@/services/mailer/social-accounts";
import {
  ensureSocialDrafts,
  loadCampaignSocialPost,
  loadSocialSettings,
  publishCampaignSocialPost,
  publishSocialPost,
  redrawSocialCard,
  saveCampaignSocialPost,
  saveSocialSettings,
  setSocialPostStatus,
  updateSocialCaption,
  updateSocialCaptions,
} from "@/services/mailer/social-posts";
import { createCampaignImageUpload } from "@/services/mailer/social-card";

export type SocialResult<T> = { success: true; data: T } | { success: false; error: string };

/**
 * Event Mailer → Social posts. Live mode only (it posts to real accounts and
 * reads the company's contacts from Firestore). The company is always the
 * signed-in owner/client admin.
 */
async function tenant(): Promise<string> {
  const admin = await getCurrentAdmin();
  if (!admin || (admin.role !== "owner" && admin.role !== "client")) throw new MailerError("Sign in with your company's admin account.");
  if (getMailerMode() !== "live" || configuredBackendName() !== "firestore") {
    throw new MailerError("Social posts work in live mode only — they post to your real accounts.");
  }
  return admin.id;
}

async function mailerData(tenantId: string): Promise<MailerData> {
  const snap = await mailerTenantDoc(tenantId).collection("mailer").doc("data").get();
  if (!snap.exists) throw new MailerError("Add your contacts in the Mailer first.");
  return JSON.parse(String(snap.get("json"))) as MailerData;
}

async function attempt<T>(run: () => Promise<T>): Promise<SocialResult<T>> {
  try {
    return { success: true, data: await run() };
  } catch (err) {
    if (err instanceof MailerError) return { success: false, error: err.message };
    console.error("[mailer] social action failed", { name: (err as Error)?.name, message: (err as Error)?.message });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export interface SocialPageData {
  accounts: SocialAccountView[];
  settings: SocialSettings;
  posts: SocialPost[];
  /** Celebrating that day, but they haven't agreed to public posts. */
  leftOut: { id: string; name: string }[];
}

/** Everything the page shows for `date`; drafts for that day are created or refreshed. */
export async function loadSocialAction(input: { date: string }): Promise<SocialResult<SocialPageData>> {
  return attempt(async () => {
    const id = await tenant();
    const date = String(input?.date ?? "");
    const data = await mailerData(id);
    const [accounts, settings, posts] = await Promise.all([
      listSocialAccounts(id),
      loadSocialSettings(id),
      ensureSocialDrafts(id, data, date),
    ]);
    return { accounts, settings, posts, leftOut: leftOutOfPosts(data, date) };
  });
}

export async function saveSocialSettingsAction(input: SocialSettings): Promise<SocialResult<SocialSettings>> {
  return attempt(async () => saveSocialSettings(await tenant(), input));
}

export async function updateSocialCaptionAction(input: { id: string; caption: string }): Promise<SocialResult<SocialPost>> {
  return attempt(async () => updateSocialCaption(await tenant(), String(input?.id ?? ""), input?.caption));
}

/** Publish page: saves the separate LinkedIn / Instagram versions of a draft. */
export async function updateSocialCaptionsAction(input: { id: string; linkedin?: string; instagram?: string }): Promise<SocialResult<SocialPost>> {
  return attempt(async () => {
    const id = String(input?.id ?? "");
    const texts: Record<string, string> = {};
    if (typeof input?.linkedin === "string") texts.linkedin = input.linkedin;
    if (typeof input?.instagram === "string") texts.instagram = input.instagram;
    return updateSocialCaptions(await tenant(), id, texts);
  });
}

export async function setSocialPostStatusAction(input: { id: string; status: "draft" | "dismissed" }): Promise<SocialResult<SocialPost>> {
  return attempt(async () => setSocialPostStatus(await tenant(), String(input?.id ?? ""), input?.status === "dismissed" ? "dismissed" : "draft"));
}

export async function redrawSocialCardAction(input: { id: string }): Promise<SocialResult<SocialPost>> {
  return attempt(async () => {
    const id = await tenant();
    return redrawSocialCard(id, await mailerData(id), String(input?.id ?? ""));
  });
}

export async function publishSocialPostAction(input: { id: string; networks: SocialProvider[] }): Promise<SocialResult<SocialPost>> {
  return attempt(async () => {
    const id = await tenant();
    const networks = [...new Set((Array.isArray(input?.networks) ? input.networks : []).filter(isSocialProvider))];
    const accounts = await listSocialAccounts(id);
    for (const n of networks) {
      if (!accounts.find((a) => a.provider === n)?.connected) throw new MailerError(`Connect ${n === "linkedin" ? "LinkedIn" : "Instagram"} first.`);
    }
    return publishSocialPost(id, String(input?.id ?? ""), networks);
  });
}

export async function disconnectSocialAction(input: { provider: SocialProvider }): Promise<SocialResult<null>> {
  return attempt(async () => {
    if (!isSocialProvider(input?.provider)) throw new MailerError("Unknown network.");
    await disconnectSocial(await tenant(), input.provider);
    return null;
  });
}

/** Event Mailer → Instagram Settings: the company's Meta app details (App Secret never comes back). */
export async function loadInstagramConfigAction(): Promise<SocialResult<{ config: InstagramConfigView; connectedAs: string | null }>> {
  return attempt(async () => {
    const id = await tenant();
    const [config, accounts] = await Promise.all([loadInstagramConfig(id), listSocialAccounts(id)]);
    const ig = accounts.find((a) => a.provider === "instagram");
    return { config, connectedAs: ig?.connected ? ig.name : null };
  });
}

export async function saveInstagramConfigAction(input: {
  appId: string;
  appSecret: string;
  configId: string;
  accountId: string;
  graphVersion: string;
}): Promise<SocialResult<InstagramConfigView>> {
  return attempt(async () => saveInstagramConfig(await tenant(), input));
}

export async function clearInstagramConfigAction(): Promise<SocialResult<InstagramConfigView>> {
  return attempt(async () => clearInstagramConfig(await tenant()));
}

/** Event Mailer → LinkedIn Settings: the company's LinkedIn app (Client Secret never comes back). */
export async function loadLinkedInConfigAction(): Promise<SocialResult<{ config: LinkedInConfigView; connectedAs: string | null; expiresAt: string | null }>> {
  return attempt(async () => {
    const id = await tenant();
    const [config, accounts] = await Promise.all([loadLinkedInConfig(id), listSocialAccounts(id)]);
    const li = accounts.find((a) => a.provider === "linkedin");
    return { config, connectedAs: li?.connected ? li.name : null, expiresAt: li?.connected ? li.expiresAt : null };
  });
}

export async function saveLinkedInConfigAction(input: { clientId: string; clientSecret: string; apiVersion: string }): Promise<SocialResult<LinkedInConfigView>> {
  return attempt(async () => saveLinkedInConfig(await tenant(), input));
}

export async function clearLinkedInConfigAction(): Promise<SocialResult<LinkedInConfigView>> {
  return attempt(async () => clearLinkedInConfig(await tenant()));
}

// --- Campaign editor → "Also share on" -----------------------------------------------

export interface CampaignSocialData {
  accounts: SocialAccountView[];
  /** The campaign's saved post, or null when it has none yet. */
  post: CampaignSocialPost | null;
}

/** Connected accounts and the campaign's saved post (campaignId empty = a campaign not saved yet). */
export async function loadCampaignSocialAction(input: { campaignId?: string | null }): Promise<SocialResult<CampaignSocialData>> {
  return attempt(async () => {
    const id = await tenant();
    const campaignId = String(input?.campaignId ?? "");
    const [accounts, post] = await Promise.all([listSocialAccounts(id), campaignId ? loadCampaignSocialPost(id, campaignId) : Promise.resolve(null)]);
    return { accounts, post };
  });
}

/** Saves the card text and captions; draws the cards when needed. The campaign must be saved first. */
export async function saveCampaignSocialAction(input: {
  campaignId: string;
  headline: string;
  subline: string;
  captions: Partial<Record<SocialProvider, string>>;
  imageSource: "email" | "card";
  emailImages?: Partial<Record<SocialProvider, string>>;
}): Promise<SocialResult<CampaignSocialPost>> {
  return attempt(async () => {
    const id = await tenant();
    return saveCampaignSocialPost(id, await mailerData(id), String(input?.campaignId ?? ""), {
      headline: input?.headline,
      subline: input?.subline,
      captions: input?.captions,
      imageSource: input?.imageSource,
      emailImages: input?.emailImages,
    });
  });
}

/** A one-time upload link for the picture of the email (made in the browser) for one network. */
export async function createCampaignImageUploadAction(input: {
  campaignId: string;
  network: SocialProvider;
  size: number;
}): Promise<SocialResult<{ signedUrl: string; publicUrl: string }>> {
  return attempt(async () => {
    const id = await tenant();
    if (!isSocialProvider(input?.network)) throw new MailerError("Unknown network.");
    return createCampaignImageUpload(id, String(input?.campaignId ?? ""), input.network, input?.size);
  });
}

/** Posts the campaign's saved post to the chosen networks (each at most once). */
export async function publishCampaignSocialAction(input: { campaignId: string; networks: SocialProvider[] }): Promise<SocialResult<CampaignSocialPost>> {
  return attempt(async () => {
    const id = await tenant();
    const networks = [...new Set((Array.isArray(input?.networks) ? input.networks : []).filter(isSocialProvider))];
    const accounts = await listSocialAccounts(id);
    for (const n of networks) {
      if (!accounts.find((a) => a.provider === n)?.connected) throw new MailerError(`Connect ${n === "linkedin" ? "LinkedIn" : "Instagram"} first.`);
    }
    return publishCampaignSocialPost(id, String(input?.campaignId ?? ""), networks);
  });
}

/** Connects Instagram with an access token pasted from the Meta dashboard (checked with Meta first). */
export async function connectInstagramTokenAction(input: { token: string; accountId: string }): Promise<SocialResult<SocialAccountView>> {
  return attempt(async () => connectInstagramWithToken(await tenant(), input));
}
