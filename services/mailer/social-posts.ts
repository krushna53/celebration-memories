import "server-only";

import type { MailerData } from "@/types/mailer";
import {
  CAMPAIGN_HEADLINE_MAX,
  CAMPAIGN_SUBLINE_MAX,
  CAPTION_MAX,
  campaignCanBeShared,
  NETWORK_TEXT_MAX,
  captionFor,
  imageFor,
  cleanSocialSettings,
  defaultSocialSettings,
  linkedinApiVersion,
  linkedinCommentary,
  socialCaption,
  socialPostId,
  type CampaignSocialPost,
  type SocialKind,
  type SocialPost,
  type SocialProvider,
  type SocialSettings,
  type SocialTarget,
} from "@/lib/mailer/social";
import { celebrantsOn, defaultAnnouncementSchedule, joinNames } from "@/lib/mailer/announcements";
import { automationSettingsOf, isValidCalendarDate } from "@/lib/mailer/automations";
import { brandOf } from "@/lib/mailer/brand";
import { contactDisplayName } from "@/lib/mailer/email";
import { agreedToPublicPosts } from "@/lib/mailer/privacy";
import { MailerError } from "@/features/mailer/repository/types";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import { graphBase, socialCredentials } from "@/services/mailer/social-accounts";
import { requireActivePlan } from "@/services/mailer/subscription";
import { createCampaignCard, createSocialCard, ownCampaignImage, removeSocialCard, type CampaignCardInput, type CardInput } from "@/services/mailer/social-card";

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
const NETWORKS: SocialProvider[] = ["linkedin", "instagram"];

/** Each network's own card design (wide for LinkedIn, tall for Instagram). */
async function drawNetworkCards(tenantId: string, id: string, input: CardInput): Promise<Partial<Record<SocialProvider, string>>> {
  const urls = await Promise.all(NETWORKS.map((n) => createSocialCard(tenantId, id, input, n)));
  return Object.fromEntries(NETWORKS.map((n, i) => [n, urls[i]]));
}

/** What the cards' look depends on besides the people: brand colours, logo and company name. */
function cardKeyOf(card: CardInput): string {
  return JSON.stringify([card.brand?.primaryColor ?? "", card.brand?.secondaryColor ?? "", card.brand?.logoUrl ?? "", card.companyName]);
}

async function removeNetworkCards(tenantId: string, images: SocialPost["images"]): Promise<void> {
  await Promise.all(NETWORKS.map((n) => removeSocialCard(tenantId, images?.[n])));
}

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
  // Posts are public: only people who agreed to be named.
  return celebrantsOn(data, kind === "birthday" ? "birthday_announcement" : "anniversary_announcement", [date]).filter((p) => agreedToPublicPosts(p.contact));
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
    if (existing && existing.status !== "draft") continue;
    if (people.length === 0) {
      // Nobody left to name (they withdrew, or their date changed): the draft and its public card go too.
      if (existing && !Object.values(existing.targets ?? {}).some((t) => t?.status === "posting")) {
        await ref.delete();
        await removeSocialCard(tenantId, existing.imageUrl);
        await removeNetworkCards(tenantId, existing.images);
      }
      continue;
    }
    const ids = people.map((p) => p.contact.id);
    if (existing && existing.celebrantIds.join() === ids.join()) {
      const card: CardInput = { kind, names: existing.celebrantNames, years: existing.years, companyName, brand };
      if (existing.cardKey !== cardKeyOf(card)) {
        // Brand Settings (colours, logo) or the company name changed since the
        // cards were drawn: draw all of them again so the draft shows the new look.
        const [imageUrl, images] = await Promise.all([createSocialCard(tenantId, existing.id, card), drawNetworkCards(tenantId, existing.id, card)]);
        await removeSocialCard(tenantId, existing.imageUrl);
        await removeNetworkCards(tenantId, existing.images);
        await ref.set({ ...existing, imageUrl, images, cardKey: cardKeyOf(card), updatedAt: now });
      } else if (!existing.images?.linkedin || !existing.images?.instagram) {
        // A draft from before LinkedIn / Instagram had their own cards: add them once.
        const images = await drawNetworkCards(tenantId, existing.id, card);
        await removeNetworkCards(tenantId, existing.images);
        await ref.set({ ...existing, images, updatedAt: now });
      }
      continue;
    }

    const names = people.map((p) => contactDisplayName(p.contact));
    const years = people.map((p) => p.years);
    const card: CardInput = { kind, names, years, companyName, brand };
    const [imageUrl, images] = await Promise.all([createSocialCard(tenantId, socialPostId(kind, date), card), drawNetworkCards(tenantId, socialPostId(kind, date), card)]);
    if (existing?.imageUrl) await removeSocialCard(tenantId, existing.imageUrl);
    await removeNetworkCards(tenantId, existing?.images);
    // An edited caption is kept when someone is added, but not when someone is taken out: it may still name them.
    const keepText = Boolean(existing?.captionEdited) && existing!.celebrantIds.every((id) => ids.includes(id));
    const post: SocialPost = {
      id: socialPostId(kind, date),
      kind,
      date,
      celebrantIds: ids,
      celebrantNames: names,
      years,
      caption: keepText ? existing!.caption : socialCaption(kind, people, settings, companyName),
      ...(keepText && existing?.captions ? { captions: existing.captions } : {}),
      captionEdited: keepText,
      imageUrl,
      images,
      cardKey: cardKeyOf(card),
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
  // One caption for both networks again (the Social posts page): drop the Publish page's separate versions.
  const next: SocialPost = { ...post, caption: text, captionEdited: true, updatedAt: new Date().toISOString() };
  delete next.captions;
  await postsCol(tenantId).doc(id).set(next);
  return next;
}

/**
 * The Publish page's separate LinkedIn / Instagram versions of a draft.
 * Only the networks given are changed; each is checked against that
 * network's own length limit.
 */
export async function updateSocialCaptions(tenantId: string, id: string, input: unknown): Promise<SocialPost> {
  const post = await getPost(tenantId, id);
  if ((["linkedin", "instagram"] as SocialProvider[]).every((n) => post.targets?.[n]?.status === "posted")) {
    throw new MailerError("This post has already been published.");
  }
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const captions = { ...(post.captions ?? {}) };
  for (const network of ["linkedin", "instagram"] as SocialProvider[]) {
    if (!(network in raw)) continue;
    if (post.targets?.[network]?.status === "posted") continue; // what's live stays as it was posted
    const text = typeof raw[network] === "string" ? (raw[network] as string).replace(/\r\n/g, "\n").trim() : "";
    const label = network === "linkedin" ? "LinkedIn" : "Instagram";
    if (!text) throw new MailerError(`Write the ${label} text first.`);
    if (text.length > NETWORK_TEXT_MAX[network]) {
      throw new MailerError(`Keep the ${label} text under ${NETWORK_TEXT_MAX[network].toLocaleString("en-IN")} characters.`);
    }
    captions[network] = text;
  }
  const next: SocialPost = { ...post, captions, captionEdited: true, updatedAt: new Date().toISOString() };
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
  const card: CardInput = { kind: post.kind, names: post.celebrantNames, years: post.years, companyName, brand: brandOf(data) };
  const [imageUrl, images] = await Promise.all([createSocialCard(tenantId, id, card), drawNetworkCards(tenantId, id, card)]);
  await removeSocialCard(tenantId, post.imageUrl);
  await removeNetworkCards(tenantId, post.images);
  const next = { ...post, imageUrl, images, cardKey: cardKeyOf(card), updatedAt: new Date().toISOString() };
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

/** What one network posts: the text, the card's public URL, and a title (LinkedIn shows it on the image). */
interface PostContent {
  text: string;
  imageUrl: string | null;
  title: string;
}

/** LinkedIn (member profile): upload the card with the Images API, then create the post with the Posts API. */
async function postToLinkedIn(tenantId: string, content: PostContent, fetcher: typeof fetch): Promise<{ postId: string; url: string | null }> {
  if (!content.imageUrl) throw new MailerError("The card image is missing — create it again first.");
  const img = await fetcher(content.imageUrl);
  if (!img.ok) throw new MailerError("Couldn't load the card image.");
  const image = Buffer.from(await img.arrayBuffer());

  const { accountId, token, apiVersion } = await socialCredentials(tenantId, "linkedin", fetcher);
  const author = `urn:li:person:${accountId}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    "LinkedIn-Version": linkedinApiVersion(Date.now(), apiVersion),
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
      commentary: linkedinCommentary(content.text),
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { media: { title: content.title, id: value.image } },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
  });
  if (!res.ok) throw apiError("LinkedIn", res.status, await json(res));
  const urn = res.headers.get("x-restli-id") ?? res.headers.get("x-linkedin-id") ?? "";
  return { postId: urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : null };
}

/** Instagram (business/creator account): create a media container from the public JPEG, wait until it's ready, publish. */
async function postToInstagram(tenantId: string, content: PostContent, fetcher: typeof fetch): Promise<{ postId: string; url: string | null }> {
  if (!content.imageUrl) throw new MailerError("Instagram needs the card image — create it again first.");
  const { accountId, token, graphHost, graphVersion } = await socialCredentials(tenantId, "instagram", fetcher);
  // Same media → media_publish steps on both hosts; which one depends on how the account was connected.
  const base = graphBase(graphHost, graphVersion);

  const created = await fetcher(`${base}/${accountId}/media`, {
    method: "POST",
    body: new URLSearchParams({ image_url: content.imageUrl, caption: content.text, access_token: token }),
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

type Targets = Partial<Record<SocialProvider, SocialTarget>>;

/**
 * Posts a stored document (a birthday / anniversary draft or a campaign's
 * post) to the chosen networks. Each network is claimed first (status
 * "posting") in a transaction, so it's posted at most once; a failure is
 * recorded and can be retried. `check` can refuse the whole thing (e.g. a
 * dismissed draft); `finish` adds anything else to the saved document.
 */
async function postStored<T extends { targets: Targets }>(
  tenantId: string,
  ref: FirebaseFirestore.DocumentReference,
  networks: SocialProvider[],
  content: (doc: T, network: SocialProvider) => PostContent,
  fetcher: typeof fetch,
  hooks: { check?: (doc: T) => void; finish?: (doc: T, targets: Targets) => Partial<T> } = {},
): Promise<T> {
  if (networks.length === 0) throw new MailerError("Choose where to post.");

  const claimed = await mailerFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new MailerError("That post doesn't exist.");
    const doc = snap.data() as T;
    hooks.check?.(doc);
    const mine = networks.filter((n) => {
      const t = doc.targets?.[n];
      // "posting" for more than 10 minutes means a crashed attempt — allow a retry.
      return !t || t.status === "failed" || (t.status === "posting" && Date.now() - Date.parse(t.at) > 10 * 60 * 1000);
    });
    const at = new Date().toISOString();
    const targets = { ...doc.targets };
    for (const n of mine) targets[n] = { status: "posting", postId: null, url: null, error: null, at };
    tx.set(ref, { ...doc, targets, updatedAt: at });
    return { doc: { ...doc, targets }, mine };
  });
  if (claimed.mine.length === 0) throw new MailerError("Already posted there.");

  const results: Targets = {};
  for (const network of claimed.mine) {
    const at = () => new Date().toISOString();
    try {
      const what = content(claimed.doc, network);
      const done = network === "linkedin" ? await postToLinkedIn(tenantId, what, fetcher) : await postToInstagram(tenantId, what, fetcher);
      results[network] = { status: "posted", postId: done.postId, url: done.url, error: null, at: at() };
    } catch (err) {
      const message = err instanceof MailerError ? err.message : "Something went wrong while posting.";
      if (!(err instanceof MailerError)) console.error("[mailer] social post failed", { network, name: (err as Error)?.name });
      results[network] = { status: "failed", postId: null, url: null, error: message, at: at() };
    }
  }

  return mailerFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const doc = snap.data() as T;
    const targets = { ...doc.targets, ...results };
    const next = { ...doc, targets, ...(hooks.finish?.(doc, targets) ?? {}), updatedAt: new Date().toISOString() } as T;
    tx.set(ref, next);
    return next;
  });
}

/** Refuses a post that names someone who hasn't agreed, or has withdrawn since the draft was made. */
async function checkAgreed(tenantId: string, post: SocialPost): Promise<void> {
  const snap = await mailerTenantDoc(tenantId).collection("mailer").doc("data").get();
  const contacts = snap.exists ? (JSON.parse(String(snap.get("json"))) as MailerData).contacts : [];
  const agreed = new Set(contacts.filter(agreedToPublicPosts).map((c) => c.id));
  const missing = post.celebrantNames.filter((_, i) => !agreed.has(post.celebrantIds[i] ?? ""));
  if (missing.length) throw new MailerError(`Not posted: there's no record that ${joinNames(missing)} agreed to public posts. Refresh the day to update the post.`);
}

/** Publishes a birthday / anniversary draft to the chosen networks (each network at most once). */
export async function publishSocialPost(tenantId: string, id: string, networks: SocialProvider[], fetcher: typeof fetch = fetch): Promise<SocialPost> {
  const draft = await getPost(tenantId, id);
  await checkAgreed(tenantId, draft);
  const ref = postsCol(tenantId).doc(draft.id);
  return postStored<SocialPost>(
    tenantId,
    ref,
    networks,
    (post, network) => ({
      text: captionFor(post, network),
      imageUrl: imageFor(post, network),
      title: post.kind === "birthday" ? "Happy Birthday" : "Work Anniversary",
    }),
    fetcher,
    {
      check: (post) => {
        if (post.celebrantIds.join() !== draft.celebrantIds.join()) throw new MailerError("The people in this post just changed — check it again first.");
        if (post.status === "dismissed") throw new MailerError("This post was dismissed — restore it first.");
      },
      finish: (post, targets) => ({ status: Object.values(targets).some((t) => t?.status === "posted") ? "posted" : post.status }),
    },
  );
}

// --- campaign posts (Campaign editor → "Also share on") ---------------------------

const campaignPostsCol = (tenantId: string) => mailerTenantDoc(tenantId).collection("campaignSocialPosts");

function campaignRef(tenantId: string, campaignId: string) {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(campaignId)) throw new MailerError("That campaign doesn't exist.");
  return campaignPostsCol(tenantId).doc(campaignId);
}

/** The campaign's saved social post, or null when it never had one. */
export async function loadCampaignSocialPost(tenantId: string, campaignId: string): Promise<CampaignSocialPost | null> {
  const snap = await campaignRef(tenantId, campaignId).get();
  return snap.exists ? (snap.data() as CampaignSocialPost) : null;
}

const cleanLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * Saves a campaign's post: the card's headline and line (the cards are drawn
 * again when they, Brand Settings or the company name changed) and the
 * caption per network. A network that's already posted keeps what went out.
 */
export async function saveCampaignSocialPost(
  tenantId: string,
  data: MailerData,
  campaignId: string,
  input: {
    headline?: unknown;
    subline?: unknown;
    captions?: Partial<Record<SocialProvider, unknown>>;
    /** "email" = pictures of the email uploaded by the browser (`emailImages`); "card" (default) = drawn here. */
    imageSource?: unknown;
    emailImages?: Partial<Record<SocialProvider, unknown>>;
  },
): Promise<CampaignSocialPost> {
  const campaign = data.campaigns.find((c) => c.id === campaignId);
  if (!campaign) throw new MailerError("Save the campaign first.");
  if (!campaignCanBeShared(campaign.kind)) throw new MailerError("Invitations aren't shared on LinkedIn or Instagram — they're personal.");
  const ref = campaignRef(tenantId, campaignId);
  const existing = await loadCampaignSocialPost(tenantId, campaignId);
  const posted = (n: SocialProvider) => existing?.targets?.[n]?.status === "posted";

  const imageSource: "email" | "card" = input.imageSource === "email" ? "email" : "card";
  const headline = cleanLine(input.headline, CAMPAIGN_HEADLINE_MAX);
  if (imageSource === "card" && !headline) throw new MailerError("Add a headline for the card.");
  const subline = cleanLine(input.subline, CAMPAIGN_SUBLINE_MAX);

  const captions: Partial<Record<SocialProvider, string>> = { ...(existing?.captions ?? {}) };
  for (const network of NETWORKS) {
    const raw = input.captions?.[network];
    if (typeof raw !== "string" || posted(network)) continue;
    const text = raw.replace(/\r\n/g, "\n").trim();
    const label = network === "linkedin" ? "LinkedIn" : "Instagram";
    if (text.length > NETWORK_TEXT_MAX[network]) throw new MailerError(`Keep the ${label} text under ${NETWORK_TEXT_MAX[network].toLocaleString("en-IN")} characters.`);
    captions[network] = text;
  }

  let images = { ...(existing?.images ?? {}) };
  let key: string;
  if (imageSource === "email") {
    // Pictures of the email, made and uploaded by the admin's browser — only this campaign's own uploads are accepted.
    key = "email";
    for (const network of NETWORKS) {
      const url = input.emailImages?.[network];
      if (url === undefined || posted(network)) continue;
      if (!ownCampaignImage(tenantId, campaignId, network, url)) throw new MailerError("That picture of the email couldn't be used — make it again.");
      if (images[network] !== url) await removeSocialCard(tenantId, images[network]);
      images[network] = url as string;
    }
  } else {
    const companyName = (automationSettingsOf(data).announcementSchedule ?? defaultAnnouncementSchedule()).companyName;
    const brand = brandOf(data);
    const card: CampaignCardInput = { headline, subline, companyName, brand };
    key = JSON.stringify([headline, subline, brand?.primaryColor ?? "", brand?.secondaryColor ?? "", brand?.logoUrl ?? "", companyName]);
    // Posted networks keep their card; the others are drawn again when anything on the card changed.
    const redraw = NETWORKS.filter((n) => !posted(n) && (existing?.cardKey !== key || !images[n]));
    if (redraw.length) {
      const urls = await Promise.all(redraw.map((n) => createCampaignCard(tenantId, campaignId, card, n)));
      await Promise.all(redraw.map((n) => removeSocialCard(tenantId, images[n])));
      images = { ...images, ...Object.fromEntries(redraw.map((n, i) => [n, urls[i]])) };
    }
  }

  const now = new Date().toISOString();
  const next: CampaignSocialPost = {
    id: campaignId,
    headline,
    subline,
    captions,
    imageSource,
    images,
    cardKey: key,
    targets: existing?.targets ?? {},
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await ref.set(next);
  return next;
}

/** Posts a campaign's saved post to the chosen networks (each network at most once). */
export async function publishCampaignSocialPost(tenantId: string, campaignId: string, networks: SocialProvider[], fetcher: typeof fetch = fetch): Promise<CampaignSocialPost> {
  await requireActivePlan(tenantId);
  const ref = campaignRef(tenantId, campaignId);
  return postStored<CampaignSocialPost>(
    tenantId,
    ref,
    networks,
    (post, network) => {
      const text = post.captions?.[network]?.trim() ?? "";
      if (!text) throw new MailerError(`Write the ${network === "linkedin" ? "LinkedIn" : "Instagram"} text first.`);
      return { text, imageUrl: post.images?.[network] ?? null, title: post.headline || "A message from our team" };
    },
    fetcher,
  );
}
