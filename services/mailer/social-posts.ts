import "server-only";

import type { MailerData } from "@/types/mailer";
import {
  CAPTION_MAX,
  cleanSocialSettings,
  defaultSocialSettings,
  linkedinApiVersion,
  linkedinCommentary,
  socialCaption,
  socialPostId,
  type SocialKind,
  type SocialPost,
  type SocialProvider,
  type SocialSettings,
  type SocialTarget,
} from "@/lib/mailer/social";
import { celebrantsOn, defaultAnnouncementSchedule } from "@/lib/mailer/announcements";
import { automationSettingsOf, isValidCalendarDate } from "@/lib/mailer/automations";
import { brandOf } from "@/lib/mailer/brand";
import { contactDisplayName } from "@/lib/mailer/email";
import { MailerError } from "@/features/mailer/repository/types";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import { graphBase, socialCredentials } from "@/services/mailer/social-accounts";
import { createSocialCard, removeSocialCard } from "@/services/mailer/social-card";

/**
 * Social post drafts and posting (lib/mailer/social.ts has the rules).
 *
 *   mailerTenants/{tenantId}/socialPosts/{kind_date}   one draft per type per day
 *   mailerTenants/{tenantId}/social/settings           caption templates
 *
 * A draft is created (or brought up to date) for a day when the Social posts
 * page opens it: who's celebrating comes from the contacts' dates, the card
 * from Brand Settings. Nothing is posted until an admin clicks "Post now";
 * each network is claimed in a transaction first, so a double click or two
 * admins can't post the same thing twice.
 */

const KINDS: SocialKind[] = ["birthday", "anniversary"];

const postsCol = (tenantId: string) => mailerTenantDoc(tenantId).collection("socialPosts");
const settingsRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("social").doc("settings");

export async function loadSocialSettings(tenantId: string): Promise<SocialSettings> {
  const snap = await settingsRef(tenantId).get();
  return snap.exists ? cleanSocialSettings(snap.data()) : defaultSocialSettings();
}

export async function saveSocialSettings(tenantId: string, input: unknown): Promise<SocialSettings> {
  const clean = cleanSocialSettings(input);
  await settingsRef(tenantId).set(clean);
  return clean;
}

function celebrationsFor(data: MailerData, kind: SocialKind, date: string) {
  return celebrantsOn(data, kind === "birthday" ? "birthday_announcement" : "anniversary_announcement", [date]);
}

/**
 * The drafts for `date`: creates a draft for each type with someone to
 * celebrate, and refreshes an unposted draft whose people changed (its
 * caption too, unless an admin already edited it). Returns every post of
 * that day, posted ones included.
 */
export async function ensureSocialDrafts(tenantId: string, data: MailerData, date: string): Promise<SocialPost[]> {
  if (!isValidCalendarDate(date)) throw new MailerError("Pick a valid day.");
  const settings = await loadSocialSettings(tenantId);
  const companyName = (automationSettingsOf(data).announcementSchedule ?? defaultAnnouncementSchedule()).companyName;
  const brand = brandOf(data);
  const now = new Date().toISOString();

  for (const kind of KINDS) {
    const people = celebrationsFor(data, kind, date);
    const ref = postsCol(tenantId).doc(socialPostId(kind, date));
    const snap = await ref.get();
    const existing = snap.exists ? (snap.data() as SocialPost) : null;
    if (people.length === 0) continue;
    const ids = people.map((p) => p.contact.id);
    if (existing && (existing.status !== "draft" || existing.celebrantIds.join() === ids.join())) continue;

    const names = people.map((p) => contactDisplayName(p.contact));
    const years = people.map((p) => p.years);
    const imageUrl = await createSocialCard(tenantId, socialPostId(kind, date), { kind, names, years, companyName, brand });
    if (existing?.imageUrl) await removeSocialCard(tenantId, existing.imageUrl);
    const post: SocialPost = {
      id: socialPostId(kind, date),
      kind,
      date,
      celebrantIds: ids,
      celebrantNames: names,
      years,
      caption: existing?.captionEdited ? existing.caption : socialCaption(kind, people, settings, companyName),
      captionEdited: existing?.captionEdited ?? false,
      imageUrl,
      status: "draft",
      targets: existing?.targets ?? {},
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await ref.set(post);
  }

  const all = await postsCol(tenantId).where("date", "==", date).get();
  return all.docs.map((d) => d.data() as SocialPost).sort((a, b) => a.kind.localeCompare(b.kind));
}

/** The posts already saved for `date` — read-only, creates nothing (the Claude connector uses it). */
export async function listSocialPosts(tenantId: string, date: string): Promise<SocialPost[]> {
  if (!isValidCalendarDate(date)) throw new MailerError("Pick a valid day.");
  const all = await postsCol(tenantId).where("date", "==", date).get();
  return all.docs.map((d) => d.data() as SocialPost).sort((a, b) => a.kind.localeCompare(b.kind));
}

async function getPost(tenantId: string, id: string): Promise<SocialPost> {
  if (!/^(birthday|anniversary)_\d{4}-\d{2}-\d{2}$/.test(id)) throw new MailerError("That post doesn't exist.");
  const snap = await postsCol(tenantId).doc(id).get();
  if (!snap.exists) throw new MailerError("That post doesn't exist.");
  return snap.data() as SocialPost;
}

export async function updateSocialCaption(tenantId: string, id: string, caption: unknown): Promise<SocialPost> {
  const post = await getPost(tenantId, id);
  if (post.status === "posted") throw new MailerError("This post has already been published.");
  const text = typeof caption === "string" ? caption.replace(/\r\n/g, "\n").trim() : "";
  if (!text) throw new MailerError("Write a caption first.");
  if (text.length > CAPTION_MAX) throw new MailerError(`Keep the caption under ${CAPTION_MAX.toLocaleString("en-IN")} characters (Instagram's limit).`);
  const next = { ...post, caption: text, captionEdited: true, updatedAt: new Date().toISOString() };
  await postsCol(tenantId).doc(id).set(next);
  return next;
}

export async function setSocialPostStatus(tenantId: string, id: string, status: "draft" | "dismissed"): Promise<SocialPost> {
  const post = await getPost(tenantId, id);
  if (post.status === "posted") throw new MailerError("This post has already been published.");
  const next = { ...post, status, updatedAt: new Date().toISOString() };
  await postsCol(tenantId).doc(id).set(next);
  return next;
}

/** Draws the card again (e.g. after changing Brand Settings). */
export async function redrawSocialCard(tenantId: string, data: MailerData, id: string): Promise<SocialPost> {
  const post = await getPost(tenantId, id);
  if (post.status === "posted") throw new MailerError("This post has already been published.");
  const companyName = (automationSettingsOf(data).announcementSchedule ?? defaultAnnouncementSchedule()).companyName;
  const imageUrl = await createSocialCard(tenantId, id, { kind: post.kind, names: post.celebrantNames, years: post.years, companyName, brand: brandOf(data) });
  await removeSocialCard(tenantId, post.imageUrl);
  const next = { ...post, imageUrl, updatedAt: new Date().toISOString() };
  await postsCol(tenantId).doc(id).set(next);
  return next;
}

// --- posting ------------------------------------------------------------------

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function json(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function apiError(network: string, status: number, body: Record<string, unknown>): MailerError {
  if (status === 401) return new MailerError(`The ${network} connection has expired — connect it again.`);
  const inner = body.error as { message?: unknown } | string | undefined;
  const message =
    (typeof inner === "object" && typeof inner?.message === "string" && inner.message) ||
    (typeof body.message === "string" && body.message) ||
    (typeof inner === "string" && inner) ||
    `${network} answered ${status}.`;
  return new MailerError(`${network}: ${String(message).slice(0, 300)}`);
}

/** LinkedIn (member profile): upload the card with the Images API, then create the post with the Posts API. */
async function postToLinkedIn(tenantId: string, post: SocialPost, image: Buffer, fetcher: typeof fetch): Promise<{ postId: string; url: string | null }> {
  const { accountId, token } = await socialCredentials(tenantId, "linkedin", fetcher);
  const author = `urn:li:person:${accountId}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    "LinkedIn-Version": linkedinApiVersion(Date.now(), process.env.LINKEDIN_API_VERSION),
    "X-Restli-Protocol-Version": "2.0.0",
    "Content-Type": "application/json",
  };
  const init = await fetcher("https://api.linkedin.com/rest/images?action=initializeUpload", {
    method: "POST",
    headers,
    body: JSON.stringify({ initializeUploadRequest: { owner: author } }),
  });
  const initBody = await json(init);
  const value = initBody.value as { uploadUrl?: string; image?: string } | undefined;
  if (!init.ok || !value?.uploadUrl || !value.image) throw apiError("LinkedIn", init.status, initBody);
  const upload = await fetcher(value.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" }, body: new Uint8Array(image) });
  if (!upload.ok) throw apiError("LinkedIn", upload.status, await json(upload));

  const res = await fetcher("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers,
    body: JSON.stringify({
      author,
      commentary: linkedinCommentary(post.caption),
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { media: { title: post.kind === "birthday" ? "Happy Birthday" : "Work Anniversary", id: value.image } },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
  });
  if (!res.ok) throw apiError("LinkedIn", res.status, await json(res));
  const urn = res.headers.get("x-restli-id") ?? res.headers.get("x-linkedin-id") ?? "";
  return { postId: urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : null };
}

/** Instagram (business/creator account): create a media container from the public JPEG, wait until it's ready, publish. */
async function postToInstagram(tenantId: string, post: SocialPost, fetcher: typeof fetch): Promise<{ postId: string; url: string | null }> {
  if (!post.imageUrl) throw new MailerError("Instagram needs the card image — create it again first.");
  const { accountId, token, graphHost, graphVersion } = await socialCredentials(tenantId, "instagram", fetcher);
  // Same media → media_publish steps on both hosts; which one depends on how the account was connected.
  const base = graphBase(graphHost, graphVersion);

  const created = await fetcher(`${base}/${accountId}/media`, {
    method: "POST",
    body: new URLSearchParams({ image_url: post.imageUrl, caption: post.caption, access_token: token }),
  });
  const container = await json(created);
  if (!created.ok || typeof container.id !== "string") throw apiError("Instagram", created.status, container);

  // Instagram fetches and processes the image first; publishing before that fails.
  for (let i = 0; i < 10; i += 1) {
    const check = await fetcher(`${base}/${container.id}?${new URLSearchParams({ fields: "status_code", access_token: token })}`);
    const status = (await json(check)).status_code;
    if (status === "FINISHED") break;
    if (status === "ERROR" || status === "EXPIRED") throw new MailerError("Instagram couldn't process the card image. Try again in a minute.");
    await sleep(2000);
  }

  const published = await fetcher(`${base}/${accountId}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({ creation_id: container.id, access_token: token }),
  });
  const media = await json(published);
  if (!published.ok || typeof media.id !== "string") throw apiError("Instagram", published.status, media);
  let url: string | null = null;
  try {
    const link = await json(await fetcher(`${base}/${media.id}?${new URLSearchParams({ fields: "permalink", access_token: token })}`));
    url = typeof link.permalink === "string" ? link.permalink : null;
  } catch {
    // The post is live either way.
  }
  return { postId: media.id, url };
}

/**
 * Publishes a draft to the chosen networks. Each network is claimed first
 * (status "posting") in a transaction, so it's posted at most once; a
 * failure is recorded and can be retried.
 */
export async function publishSocialPost(tenantId: string, id: string, networks: SocialProvider[], fetcher: typeof fetch = fetch): Promise<SocialPost> {
  if (networks.length === 0) throw new MailerError("Choose where to post.");
  const ref = postsCol(tenantId).doc((await getPost(tenantId, id)).id);

  const claimed = await mailerFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const post = snap.data() as SocialPost;
    if (post.status === "dismissed") throw new MailerError("This post was dismissed — restore it first.");
    const mine = networks.filter((n) => {
      const t = post.targets?.[n];
      // "posting" for more than 10 minutes means a crashed attempt — allow a retry.
      return !t || t.status === "failed" || (t.status === "posting" && Date.now() - Date.parse(t.at) > 10 * 60 * 1000);
    });
    const at = new Date().toISOString();
    const targets = { ...post.targets };
    for (const n of mine) targets[n] = { status: "posting", postId: null, url: null, error: null, at };
    tx.set(ref, { ...post, targets, updatedAt: at });
    return { post: { ...post, targets }, mine };
  });
  if (claimed.mine.length === 0) throw new MailerError("Already posted there.");

  let image: Buffer | null = null;
  const results: Partial<Record<SocialProvider, SocialTarget>> = {};
  for (const network of claimed.mine) {
    const at = () => new Date().toISOString();
    try {
      let done: { postId: string; url: string | null };
      if (network === "linkedin") {
        if (!image) {
          if (!claimed.post.imageUrl) throw new MailerError("The card image is missing — create it again first.");
          const res = await fetcher(claimed.post.imageUrl);
          if (!res.ok) throw new MailerError("Couldn't load the card image.");
          image = Buffer.from(await res.arrayBuffer());
        }
        done = await postToLinkedIn(tenantId, claimed.post, image, fetcher);
      } else {
        done = await postToInstagram(tenantId, claimed.post, fetcher);
      }
      results[network] = { status: "posted", postId: done.postId, url: done.url, error: null, at: at() };
    } catch (err) {
      const message = err instanceof MailerError ? err.message : "Something went wrong while posting.";
      if (!(err instanceof MailerError)) console.error("[mailer] social post failed", { network, name: (err as Error)?.name });
      results[network] = { status: "failed", postId: null, url: null, error: message, at: at() };
    }
  }

  return mailerFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const post = snap.data() as SocialPost;
    const targets = { ...post.targets, ...results };
    const anyPosted = Object.values(targets).some((t) => t?.status === "posted");
    const next: SocialPost = { ...post, targets, status: anyPosted ? "posted" : post.status, updatedAt: new Date().toISOString() };
    tx.set(ref, next);
    return next;
  });
}
