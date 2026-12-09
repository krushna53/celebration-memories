"use server";

import type { MailerData } from "@/types/mailer";
import type { SocialAccountView, SocialPost, SocialProvider, SocialSettings } from "@/lib/mailer/social";
import { getCurrentAdmin } from "@/services/admin-auth";
import { getMailerMode } from "@/lib/mailer/mode";
import { MailerError } from "@/features/mailer/repository/types";
import { configuredBackendName } from "@/services/mailer-email-config/backend";
import { mailerTenantDoc } from "@/services/mailer-firestore";
import {
  clearInstagramConfig,
  connectInstagramWithToken,
  disconnectSocial,
  isSocialProvider,
  listSocialAccounts,
  loadInstagramConfig,
  saveInstagramConfig,
  type InstagramConfigView,
} from "@/services/mailer/social-accounts";
import {
  ensureSocialDrafts,
  loadSocialSettings,
  publishSocialPost,
  redrawSocialCard,
  saveSocialSettings,
  setSocialPostStatus,
  updateSocialCaption,
} from "@/services/mailer/social-posts";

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
}

/** Everything the page shows for `date`; drafts for that day are created or refreshed. */
export async function loadSocialAction(input: { date: string }): Promise<SocialResult<SocialPageData>> {
  return attempt(async () => {
    const id = await tenant();
    const [accounts, settings, posts] = await Promise.all([
      listSocialAccounts(id),
      loadSocialSettings(id),
      mailerData(id).then((data) => ensureSocialDrafts(id, data, String(input?.date ?? ""))),
    ]);
    return { accounts, settings, posts };
  });
}

export async function saveSocialSettingsAction(input: SocialSettings): Promise<SocialResult<SocialSettings>> {
  return attempt(async () => saveSocialSettings(await tenant(), input));
}

export async function updateSocialCaptionAction(input: { id: string; caption: string }): Promise<SocialResult<SocialPost>> {
  return attempt(async () => updateSocialCaption(await tenant(), String(input?.id ?? ""), input?.caption));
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

/** Connects Instagram with an access token pasted from the Meta dashboard (checked with Meta first). */
export async function connectInstagramTokenAction(input: { token: string; accountId: string }): Promise<SocialResult<SocialAccountView>> {
  return attempt(async () => connectInstagramWithToken(await tenant(), input));
}
