import "server-only";

import type { SocialAccountView, SocialProvider } from "@/lib/mailer/social";
import { MailerError } from "@/features/mailer/repository/types";
import { mailerTenantDoc } from "@/services/mailer-firestore";
import { credentialKeysFromEnv, decryptCredential, encryptCredential } from "@/services/mailer-email-config/secret-box";
import { requireSocialRoom } from "@/services/mailer/subscription";

/**
 * The company's connected LinkedIn profile and Instagram business account
 * (Event Mailer → Social posts). Connecting is standard OAuth: the admin is
 * sent to LinkedIn/Instagram, approves, and comes back to
 * /api/mailer/social/callback/<provider> with a code we swap for an access
 * token. The token is encrypted with MAILER_CREDENTIAL_ENCRYPTION_KEY (the
 * same key and AES-GCM box as Email Settings passwords, bound to this
 * company + provider) and stored in Firestore at
 * mailerTenants/{tenantId}/socialAccounts/{provider}. It never reaches the
 * browser.
 *
 * Server env (the app's own LinkedIn / Meta developer apps — the defaults; a
 * company can save its own on the LinkedIn / Instagram Settings pages):
 *   LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET      — products: "Sign In with LinkedIn using OpenID Connect" + "Share on LinkedIn"
 *   INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET          — "Instagram API with Instagram Login" (business/creator account)
 *   INSTAGRAM_CONFIG_ID (optional)                  — newer Meta apps only offer "Unified login" (Facebook Login
 *       for Business + a configuration with the Instagram account). Setting the configuration id switches
 *       Instagram to that flow; INSTAGRAM_APP_ID/SECRET are then the Meta app's id and secret.
 */

const LINKEDIN_SCOPES = ["openid", "profile", "w_member_social"];
const INSTAGRAM_SCOPES = ["instagram_business_basic", "instagram_business_content_publish"];

export function isSocialProvider(value: unknown): value is SocialProvider {
  return value === "linkedin" || value === "instagram";
}

/**
 * The Meta app details used for Instagram. A company can save its own on the
 * Instagram Settings page (mailerTenants/{tenantId}/social/instagramConfig,
 * App Secret encrypted); otherwise the server env above is used.
 */
export interface InstagramSettings {
  appId: string;
  appSecret: string;
  configId: string;
  accountId: string;
  graphVersion: string;
  source: "saved" | "server" | "none";
}

/** What the settings page shows — never the App Secret itself. */
export interface InstagramConfigView {
  appId: string;
  appSecretSet: boolean;
  configId: string;
  accountId: string;
  graphVersion: string;
  /** Saved on the settings page; false = using the server's .env values (if any). */
  saved: boolean;
  serverConfigured: boolean;
  updatedAt: string | null;
}

interface StoredInstagramConfig {
  appId: string;
  appSecret: string; // ciphertext
  configId: string;
  accountId: string;
  graphVersion: string;
  updatedAt: string;
}

const instagramConfigRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("social").doc("instagramConfig");
const configBinding = (tenantId: string) => ({ tenantId, configId: "social-instagram-app" });

function envInstagram(): Omit<InstagramSettings, "source"> {
  return {
    appId: process.env.INSTAGRAM_APP_ID?.trim() ?? "",
    appSecret: process.env.INSTAGRAM_APP_SECRET?.trim() ?? "",
    configId: process.env.INSTAGRAM_CONFIG_ID?.trim() ?? "",
    accountId: process.env.INSTAGRAM_ACCOUNT_ID?.trim() ?? "",
    graphVersion: process.env.INSTAGRAM_GRAPH_VERSION?.trim() ?? "",
  };
}

async function storedInstagramConfig(tenantId: string): Promise<StoredInstagramConfig | null> {
  const snap = await instagramConfigRef(tenantId).get();
  return snap.exists ? (snap.data() as StoredInstagramConfig) : null;
}

/** Saved settings win when they include an App ID; otherwise the server env (account id / version can still be saved alone). */
export async function instagramSettings(tenantId: string | undefined): Promise<InstagramSettings> {
  const env = envInstagram();
  const saved = tenantId ? await storedInstagramConfig(tenantId) : null;
  if (saved?.appId && saved.appSecret) {
    let appSecret = "";
    try {
      appSecret = decryptCredential(saved.appSecret, configBinding(tenantId!), keysOrThrow());
    } catch {
      throw new MailerError("The saved Instagram App Secret can't be read (the server's encryption key changed). Enter it again in Instagram Settings.");
    }
    return { appId: saved.appId, appSecret, configId: saved.configId, accountId: saved.accountId, graphVersion: saved.graphVersion, source: "saved" };
  }
  const merged = { ...env, accountId: saved?.accountId || env.accountId, graphVersion: saved?.graphVersion || env.graphVersion };
  return { ...merged, source: env.appId && env.appSecret ? "server" : "none" };
}

export async function loadInstagramConfig(tenantId: string): Promise<InstagramConfigView> {
  const saved = await storedInstagramConfig(tenantId);
  const env = envInstagram();
  return {
    appId: saved?.appId ?? "",
    appSecretSet: Boolean(saved?.appSecret),
    configId: saved?.configId ?? "",
    accountId: saved?.accountId ?? "",
    graphVersion: saved?.graphVersion ?? "",
    saved: Boolean(saved),
    serverConfigured: Boolean(env.appId && env.appSecret),
    updatedAt: saved?.updatedAt ?? null,
  };
}

const field = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Saves the company's Meta app details. An empty App Secret keeps the one already saved. */
export async function saveInstagramConfig(tenantId: string, input: unknown): Promise<InstagramConfigView> {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const appId = field(raw.appId);
  const appSecret = field(raw.appSecret);
  const configId = field(raw.configId);
  const accountId = field(raw.accountId);
  const graphVersion = field(raw.graphVersion);
  if (appId && !/^\d{5,25}$/.test(appId)) throw new MailerError("App ID is a number — copy it from App settings → Basic.");
  if (appSecret && !/^[A-Za-z0-9]{16,128}$/.test(appSecret)) throw new MailerError("That App Secret doesn't look right — copy it from App settings → Basic (click Show).");
  if (configId && !/^\d{5,25}$/.test(configId)) throw new MailerError("Configuration ID is a number — copy it from your Facebook Login for Business configuration.");
  if (accountId && !/^\d{5,25}$/.test(accountId)) throw new MailerError("Instagram Account ID is a number (about 17 digits).");
  if (graphVersion && !/^v\d{1,3}\.\d{1,2}$/.test(graphVersion)) throw new MailerError('Graph API version looks like "v23.0" — or leave it empty.');

  const existing = await storedInstagramConfig(tenantId);
  let secretCipher = existing?.appSecret ?? "";
  if (appSecret) secretCipher = encryptCredential(appSecret, configBinding(tenantId), keysOrThrow()).ciphertext;
  if (!appId) secretCipher = "";
  if (appId && !secretCipher) throw new MailerError("Add the App Secret too — the App ID doesn't work without it.");

  const next: StoredInstagramConfig = { appId, appSecret: secretCipher, configId, accountId, graphVersion, updatedAt: new Date().toISOString() };
  await instagramConfigRef(tenantId).set(next);
  return loadInstagramConfig(tenantId);
}

export async function clearInstagramConfig(tenantId: string): Promise<InstagramConfigView> {
  await instagramConfigRef(tenantId).delete();
  return loadInstagramConfig(tenantId);
}

async function appKeys(provider: SocialProvider, tenantId?: string): Promise<{ id: string; secret: string } | null> {
  if (provider === "instagram") {
    const s = await instagramSettings(tenantId);
    return s.appId && s.appSecret ? { id: s.appId, secret: s.appSecret } : null;
  }
  const s = await linkedinSettings(tenantId);
  return s.clientId && s.clientSecret ? { id: s.clientId, secret: s.clientSecret } : null;
}

/**
 * The LinkedIn developer app used to connect and post. A company can save its
 * own on the LinkedIn Settings page (mailerTenants/{tenantId}/social/linkedinConfig,
 * Client Secret encrypted); otherwise LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET
 * from the server env are used.
 */
export interface LinkedInSettings {
  clientId: string;
  clientSecret: string;
  /** LinkedIn-Version header (YYYYMM); empty = automatic. */
  apiVersion: string;
  source: "saved" | "server" | "none";
}

/** What the settings page shows — never the Client Secret itself. */
export interface LinkedInConfigView {
  clientId: string;
  clientSecretSet: boolean;
  apiVersion: string;
  /** Saved on the settings page; false = using the server's .env values (if any). */
  saved: boolean;
  serverConfigured: boolean;
  updatedAt: string | null;
}

interface StoredLinkedInConfig {
  clientId: string;
  clientSecret: string; // ciphertext
  apiVersion: string;
  updatedAt: string;
}

const linkedinConfigRef = (tenantId: string) => mailerTenantDoc(tenantId).collection("social").doc("linkedinConfig");
const linkedinBinding = (tenantId: string) => ({ tenantId, configId: "social-linkedin-app" });

function envLinkedIn(): Omit<LinkedInSettings, "source"> {
  return {
    clientId: process.env.LINKEDIN_CLIENT_ID?.trim() ?? "",
    clientSecret: process.env.LINKEDIN_CLIENT_SECRET?.trim() ?? "",
    apiVersion: process.env.LINKEDIN_API_VERSION?.trim() ?? "",
  };
}

async function storedLinkedInConfig(tenantId: string): Promise<StoredLinkedInConfig | null> {
  const snap = await linkedinConfigRef(tenantId).get();
  return snap.exists ? (snap.data() as StoredLinkedInConfig) : null;
}

/** Saved settings win when they include a Client ID; otherwise the server env (the API version can still be saved alone). */
export async function linkedinSettings(tenantId: string | undefined): Promise<LinkedInSettings> {
  const env = envLinkedIn();
  const saved = tenantId ? await storedLinkedInConfig(tenantId) : null;
  if (saved?.clientId && saved.clientSecret) {
    let clientSecret = "";
    try {
      clientSecret = decryptCredential(saved.clientSecret, linkedinBinding(tenantId!), keysOrThrow());
    } catch {
      throw new MailerError("The saved LinkedIn Client Secret can't be read (the server's encryption key changed). Enter it again in LinkedIn Settings.");
    }
    return { clientId: saved.clientId, clientSecret, apiVersion: saved.apiVersion, source: "saved" };
  }
  const merged = { ...env, apiVersion: saved?.apiVersion || env.apiVersion };
  return { ...merged, source: env.clientId && env.clientSecret ? "server" : "none" };
}

export async function loadLinkedInConfig(tenantId: string): Promise<LinkedInConfigView> {
  const saved = await storedLinkedInConfig(tenantId);
  const env = envLinkedIn();
  return {
    clientId: saved?.clientId ?? "",
    clientSecretSet: Boolean(saved?.clientSecret),
    apiVersion: saved?.apiVersion ?? "",
    saved: Boolean(saved),
    serverConfigured: Boolean(env.clientId && env.clientSecret),
    updatedAt: saved?.updatedAt ?? null,
  };
}

/** Saves the company's LinkedIn app. An empty Client Secret keeps the one already saved. */
export async function saveLinkedInConfig(tenantId: string, input: unknown): Promise<LinkedInConfigView> {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const clientId = field(raw.clientId);
  const clientSecret = field(raw.clientSecret);
  const apiVersion = field(raw.apiVersion);
  if (clientId && !/^[A-Za-z0-9]{8,40}$/.test(clientId)) throw new MailerError("That Client ID doesn't look right — copy it from your LinkedIn app's Auth tab.");
  if (clientSecret && !/^[A-Za-z0-9._=+/-]{10,200}$/.test(clientSecret)) {
    throw new MailerError("That Client Secret doesn't look right — copy the Primary Client Secret from your LinkedIn app's Auth tab.");
  }
  if (apiVersion && !/^\d{6}$/.test(apiVersion)) throw new MailerError('API version looks like "202510" (year + month) — or leave it empty.');

  const existing = await storedLinkedInConfig(tenantId);
  let secretCipher = existing?.clientSecret ?? "";
  if (clientSecret) secretCipher = encryptCredential(clientSecret, linkedinBinding(tenantId), keysOrThrow()).ciphertext;
  if (!clientId) secretCipher = "";
  if (clientId && !secretCipher) throw new MailerError("Add the Client Secret too — the Client ID doesn't work without it.");

  const next: StoredLinkedInConfig = { clientId, clientSecret: secretCipher, apiVersion, updatedAt: new Date().toISOString() };
  await linkedinConfigRef(tenantId).set(next);
  return loadLinkedInConfig(tenantId);
}

export async function clearLinkedInConfig(tenantId: string): Promise<LinkedInConfigView> {
  await linkedinConfigRef(tenantId).delete();
  return loadLinkedInConfig(tenantId);
}

export async function socialConfigured(provider: SocialProvider, tenantId?: string): Promise<boolean> {
  return (await appKeys(provider, tenantId)) !== null;
}

/** "facebook" = Unified login (Facebook Login for Business with a configuration); "instagram" = Instagram Login. */
export function instagramLoginFlow(configId = process.env.INSTAGRAM_CONFIG_ID?.trim() ?? ""): "facebook" | "instagram" {
  return configId ? "facebook" : "instagram";
}

/** A Graph API host, with the optional pinned version (e.g. v23.0). */
export function graphBase(host: "facebook" | "instagram", version = process.env.INSTAGRAM_GRAPH_VERSION?.trim() ?? ""): string {
  return `https://graph.${host}.com${version ? `/${version}` : ""}`;
}

export function redirectUri(origin: string, provider: SocialProvider): string {
  return `${origin.replace(/\/$/, "")}/api/mailer/social/callback/${provider}`;
}

/** Where to send the admin to approve the connection. */
export async function authorizeUrl(provider: SocialProvider, origin: string, state: string, tenantId?: string): Promise<string> {
  const keys = await appKeys(provider, tenantId);
  if (!keys) throw new MailerError(`${provider === "linkedin" ? "LinkedIn" : "Instagram"} isn't set up on the server yet.`);
  if (provider === "linkedin") {
    const q = new URLSearchParams({ response_type: "code", client_id: keys.id, redirect_uri: redirectUri(origin, provider), state, scope: LINKEDIN_SCOPES.join(" ") });
    return `https://www.linkedin.com/oauth/v2/authorization?${q}`;
  }
  const settings = await instagramSettings(tenantId);
  const configId = settings.configId;
  if (configId) {
    const version = settings.graphVersion;
    const q = new URLSearchParams({
      client_id: keys.id,
      config_id: configId,
      redirect_uri: redirectUri(origin, provider),
      response_type: "code",
      override_default_response_type: "true",
      state,
    });
    return `https://www.facebook.com${version ? `/${version}` : ""}/dialog/oauth?${q}`;
  }
  const q = new URLSearchParams({ client_id: keys.id, redirect_uri: redirectUri(origin, provider), response_type: "code", scope: INSTAGRAM_SCOPES.join(","), state });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

interface StoredAccount {
  provider: SocialProvider;
  /** LinkedIn: the member id ("sub"); Instagram: the business account's user id. */
  accountId: string;
  name: string;
  token: string;
  /** Instagram only: the Graph host the token works with. Missing on older rows = "instagram". */
  graphHost?: "facebook" | "instagram";
  expiresAt: string | null;
  connectedAt: string;
  refreshedAt: string;
}

function accountRef(tenantId: string, provider: SocialProvider) {
  return mailerTenantDoc(tenantId).collection("socialAccounts").doc(provider);
}

function keysOrThrow() {
  const keys = credentialKeysFromEnv();
  if (!keys) throw new MailerError("Connecting social accounts needs MAILER_CREDENTIAL_ENCRYPTION_KEY on the server.");
  return keys;
}

const binding = (tenantId: string, provider: SocialProvider) => ({ tenantId, configId: `social-${provider}` });

/**
 * JSON plus the exact digits of one id field. Instagram ids have 17+ digits;
 * if Meta sends one as a bare number, JSON.parse rounds it (…331 → …332) and
 * we'd post to the wrong account, so the digits are read from the raw text.
 */
async function readJsonWithId(res: Response, field: string): Promise<{ body: Record<string, unknown>; id: string | null }> {
  const text = await res.text().catch(() => "");
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // Not JSON.
  }
  const match = new RegExp(`"${field}"\\s*:\\s*"?(\\d+)`).exec(text);
  return { body, id: match?.[1] ?? null };
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const expiry = (seconds: unknown) => (typeof seconds === "number" && seconds > 0 ? new Date(Date.now() + seconds * 1000).toISOString() : null);

/** Swaps the OAuth code for a token, reads the account name, and stores it encrypted. */
export async function completeConnection(tenantId: string, provider: SocialProvider, code: string, origin: string, fetcher: typeof fetch = fetch): Promise<SocialAccountView> {
  await requireRoomFor(tenantId, provider);
  const keys = await appKeys(provider, tenantId);
  if (!keys) throw new MailerError("This network isn't set up on the server yet.");
  const ig = provider === "instagram" ? await instagramSettings(tenantId) : null;
  const redirect = redirectUri(origin, provider);
  let account: Omit<StoredAccount, "connectedAt" | "refreshedAt">;

  if (provider === "linkedin") {
    const tokenRes = await fetcher("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: keys.id, client_secret: keys.secret }),
    });
    const token = await readJson(tokenRes);
    if (!tokenRes.ok || typeof token.access_token !== "string") throw new MailerError("LinkedIn didn't accept the connection. Please try again.");
    const meRes = await fetcher("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${token.access_token}` } });
    const me = await readJson(meRes);
    if (!meRes.ok || typeof me.sub !== "string") throw new MailerError("Couldn't read your LinkedIn profile. Please try again.");
    account = { provider, accountId: me.sub, name: typeof me.name === "string" ? me.name : "LinkedIn member", token: token.access_token, expiresAt: expiry(token.expires_in) };
  } else if (instagramLoginFlow(ig?.configId) === "facebook") {
    account = await connectInstagramViaFacebook(keys, code, redirect, ig!, fetcher);
  } else {
    const shortRes = await fetcher("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: keys.id, client_secret: keys.secret, grant_type: "authorization_code", redirect_uri: redirect, code }),
    });
    const raw = await readJson(shortRes);
    // The newer API wraps it: { data: [{ access_token, user_id }] }.
    const short = (Array.isArray(raw.data) ? (raw.data[0] as Record<string, unknown>) : raw) ?? {};
    if (!shortRes.ok || typeof short.access_token !== "string") throw new MailerError("Instagram didn't accept the connection. Is it a Business or Creator account?");
    const longRes = await fetcher(
      `https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: keys.secret, access_token: short.access_token })}`,
    );
    const long = await readJson(longRes);
    const tokenValue = longRes.ok && typeof long.access_token === "string" ? long.access_token : short.access_token;
    const meRes = await fetcher(`https://graph.instagram.com/me?${new URLSearchParams({ fields: "user_id,username", access_token: tokenValue })}`);
    const { body: me, id: meId } = await readJsonWithId(meRes, "user_id");
    const accountId = meId ?? (typeof short.user_id === "string" ? short.user_id : "");
    if (!meRes.ok || !accountId) throw new MailerError("Couldn't read your Instagram account. Please try again.");
    account = { provider, accountId, name: typeof me.username === "string" ? `@${me.username}` : "Instagram account", token: tokenValue, expiresAt: expiry(long.expires_in), graphHost: "instagram" };
  }

  return storeAccount(tenantId, account);
}

async function storeAccount(tenantId: string, account: Omit<StoredAccount, "connectedAt" | "refreshedAt">): Promise<SocialAccountView> {
  const now = new Date().toISOString();
  const { ciphertext } = encryptCredential(account.token, binding(tenantId, account.provider), keysOrThrow());
  await accountRef(tenantId, account.provider).set({ ...account, token: ciphertext, connectedAt: now, refreshedAt: now });
  return { provider: account.provider, configured: true, connected: true, name: account.name, expiresAt: account.expiresAt };
}

/**
 * "Connect with an access token": the admin pastes a token generated in the
 * Meta dashboard (a system-user token from Business settings, or an
 * Instagram token from the app's Instagram API setup page) instead of going
 * through the login popup. The token is checked against Meta before it's saved.
 */
export async function connectInstagramWithToken(tenantId: string, input: unknown, fetcher: typeof fetch = fetch): Promise<SocialAccountView> {
  await requireRoomFor(tenantId, "instagram");
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const token = field(raw.token);
  const hint = field(raw.accountId);
  if (!token) throw new MailerError("Paste the access token first.");
  if (token.length < 20 || token.length > 2000 || !/^[A-Za-z0-9_\-|.]+$/.test(token)) throw new MailerError("That doesn't look like an access token — copy the whole token from Meta.");
  if (hint && !/^\d{5,25}$/.test(hint)) throw new MailerError("Instagram Account ID is a number (about 17 digits).");

  const settings = await instagramSettings(tenantId);
  const keys = settings.appId && settings.appSecret ? { id: settings.appId, secret: settings.appSecret } : null;
  let expiresAt: string | null = null;
  if (keys) {
    const debug = await readJson(
      await fetcher(`${graphBase("facebook", settings.graphVersion)}/debug_token?${new URLSearchParams({ input_token: token, access_token: `${keys.id}|${keys.secret}` })}`),
    );
    const data = (debug.data ?? {}) as { is_valid?: unknown; expires_at?: unknown };
    if (data.is_valid === false) throw new MailerError("Meta says this access token isn't valid (expired or revoked). Generate a new one.");
    if (typeof data.expires_at === "number" && data.expires_at > 0) expiresAt = new Date(data.expires_at * 1000).toISOString();
  }
  const found = await findInstagramAccount(token, keys, settings, fetcher, hint);
  return storeAccount(tenantId, { provider: "instagram", token, expiresAt, ...found });
}

/**
 * Unified login: swap the code at graph.facebook.com, then find the Instagram
 * account the token can post to. A configuration marked "Instagram Login
 * Compatible" gives a token graph.instagram.com accepts, so that's tried
 * first; otherwise the account linked to one of the user's Facebook Pages.
 */
async function connectInstagramViaFacebook(
  keys: { id: string; secret: string },
  code: string,
  redirect: string,
  settings: InstagramSettings,
  fetcher: typeof fetch,
): Promise<Omit<StoredAccount, "connectedAt" | "refreshedAt">> {
  const fb = graphBase("facebook", settings.graphVersion);
  const tokenRes = await fetcher(`${fb}/oauth/access_token?${new URLSearchParams({ client_id: keys.id, client_secret: keys.secret, redirect_uri: redirect, code })}`);
  const token = await readJson(tokenRes);
  if (!tokenRes.ok || typeof token.access_token !== "string") throw new MailerError("Meta didn't accept the connection. Please try again.");
  let accessToken = token.access_token;
  let expiresIn = token.expires_in;
  // A short-lived user token (about an hour) is swapped for a 60-day one. System-user tokens don't expire.
  if (typeof expiresIn === "number" && expiresIn > 0 && expiresIn < 7 * 24 * 60 * 60) {
    const longRes = await fetcher(
      `${fb}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: keys.id, client_secret: keys.secret, fb_exchange_token: accessToken })}`,
    );
    const long = await readJson(longRes);
    if (longRes.ok && typeof long.access_token === "string") {
      accessToken = long.access_token;
      expiresIn = long.expires_in;
    }
  }
  const found = await findInstagramAccount(accessToken, keys, settings, fetcher);
  return { provider: "instagram", token: accessToken, expiresAt: expiry(expiresIn), ...found };
}

type FoundAccount = { accountId: string; name: string; graphHost: "facebook" | "instagram" };

/**
 * Which Instagram account a token can post to. A configuration marked
 * "Instagram Login Compatible" (or an Instagram-login token) works on
 * graph.instagram.com, so that's tried first; then a Page-linked account, the
 * assets a system-user token was granted, its business portfolio's accounts,
 * and finally the configured Instagram Account ID (only if the token can read it).
 */
async function findInstagramAccount(
  accessToken: string,
  keys: { id: string; secret: string } | null,
  settings: Pick<InstagramSettings, "accountId" | "graphVersion">,
  fetcher: typeof fetch,
  prefer = "",
): Promise<FoundAccount> {
  const fb = graphBase("facebook", settings.graphVersion);

  // An account id the admin typed next to a pasted token is checked first.
  if (prefer) {
    const res = await fetcher(`${fb}/${prefer}?${new URLSearchParams({ fields: "username", access_token: accessToken })}`);
    const info = await readJson(res);
    if (res.ok && !info.error) return { accountId: prefer, name: typeof info.username === "string" ? `@${info.username}` : "Instagram account", graphHost: "facebook" };
  }

  const igRes = await fetcher(`${graphBase("instagram", settings.graphVersion)}/me?${new URLSearchParams({ fields: "user_id,username", access_token: accessToken })}`);
  const { body: igMe, id: igId } = await readJsonWithId(igRes, "user_id");
  if (igRes.ok && igId) {
    return { accountId: igId, name: typeof igMe.username === "string" ? `@${igMe.username}` : "Instagram account", graphHost: "instagram" };
  }

  const pages = await readJson(await fetcher(`${fb}/me/accounts?${new URLSearchParams({ fields: "instagram_business_account{id,username}", access_token: accessToken })}`));
  const linked = (Array.isArray(pages.data) ? pages.data : [])
    .map((p) => (p as { instagram_business_account?: { id?: unknown; username?: unknown } }).instagram_business_account)
    .find((ig) => typeof ig?.id === "string");
  if (linked && typeof linked.id === "string") {
    return { accountId: linked.id, name: typeof linked.username === "string" ? `@${linked.username}` : "Instagram account", graphHost: "facebook" };
  }

  // System-user tokens from a Business Login configuration: the Instagram
  // account isn't behind a Page — the token itself lists the assets it was
  // granted (granular_scopes[].target_ids).
  const debug = keys
    ? await readJson(await fetcher(`${fb}/debug_token?${new URLSearchParams({ input_token: accessToken, access_token: `${keys.id}|${keys.secret}` })}`))
    : {};
  const rawScopes = (debug.data as { granular_scopes?: unknown } | undefined)?.granular_scopes;
  const scopes = (Array.isArray(rawScopes) ? rawScopes : []) as { scope?: unknown; target_ids?: unknown }[];
  const idsFor = (match: (scope: string) => boolean) =>
    scopes
      .filter((s) => typeof s.scope === "string" && match(s.scope) && Array.isArray(s.target_ids))
      .flatMap((s) => (s.target_ids as unknown[]).map(String))
      .filter((id) => /^\d+$/.test(id));
  // Prefer the account the publish permission was granted on.
  const igAccountId = idsFor((s) => s === "instagram_content_publish" || s === "instagram_business_content_publish")[0] ?? idsFor((s) => s.startsWith("instagram_"))[0];
  if (igAccountId) {
    const info = await readJson(await fetcher(`${fb}/${igAccountId}?${new URLSearchParams({ fields: "username", access_token: accessToken })}`));
    return { accountId: igAccountId, name: typeof info.username === "string" ? `@${info.username}` : "Instagram account", graphHost: "facebook" };
  }

  // A system-user token whose scopes carry no target ids is good for every
  // asset assigned to it: list the Instagram accounts of its business portfolio(s).
  const listIds = (body: Record<string, unknown>) =>
    (Array.isArray(body.data) ? body.data : [])
      .map((x) => x as { id?: unknown; username?: unknown })
      .filter((x) => typeof x.id === "string" && /^\d+$/.test(x.id)) as { id: string; username?: unknown }[];
  const businesses = listIds(await readJson(await fetcher(`${fb}/me/businesses?${new URLSearchParams({ fields: "id", access_token: accessToken })}`)));
  for (const business of businesses) {
    for (const edge of ["owned_instagram_accounts", "instagram_accounts"]) {
      const accounts = listIds(await readJson(await fetcher(`${fb}/${business.id}/${edge}?${new URLSearchParams({ fields: "id,username", access_token: accessToken })}`)));
      const first = accounts[0];
      if (first) return { accountId: first.id, name: typeof first.username === "string" ? `@${first.username}` : "Instagram account", graphHost: "facebook" };
    }
  }

  // Last resort for a single-company setup: the account id set on the server,
  // used only if this token can actually read it.
  const configured = settings.accountId;
  if (configured && /^\d+$/.test(configured)) {
    const checkRes = await fetcher(`${fb}/${configured}?${new URLSearchParams({ fields: "username", access_token: accessToken })}`);
    const check = await readJson(checkRes);
    if (checkRes.ok && !check.error) {
      return { accountId: configured, name: typeof check.username === "string" ? `@${check.username}` : "Instagram account", graphHost: "facebook" };
    }
  }

  let details = "";
  if (process.env.NODE_ENV !== "production") {
    // Dev aid: what Meta answered (no tokens, no ids), to see why no account was found.
    const message = (v: unknown) => String((v as { message?: unknown } | undefined)?.message ?? "").slice(0, 160);
    const info = {
      instagramMe: `${igRes.status} ${message(igMe.error)}`.trim(),
      pages: Array.isArray(pages.data) ? `${pages.data.length} page(s)` : message(pages.error),
      grantedScopes: scopes.length ? scopes.map((s) => `${String(s.scope)}(${Array.isArray(s.target_ids) ? s.target_ids.length : 0})`).join(", ") : message(debug.error) || "none",
      tokenType: String((debug.data as { type?: unknown } | undefined)?.type ?? "?"),
      businesses: businesses.length,
      accountIdSet: Boolean(settings.accountId),
    };
    console.warn("[social] Instagram account lookup failed", info);
    details = ` [dev: ${JSON.stringify(info)}]`;
  }
  throw new MailerError(`Connected to Meta, but no Instagram business account was shared. Check that the login configuration includes your Instagram account, then connect again.${details}`);
}

/** Plan limit on connected accounts (lib/mailer/plans.ts). Reconnecting a network already connected is always allowed. */
async function requireRoomFor(tenantId: string, provider: SocialProvider): Promise<void> {
  let connected = 0;
  for (const p of ["linkedin", "instagram"] as SocialProvider[]) {
    const snap = await accountRef(tenantId, p).get();
    if (!snap.exists) continue;
    if (p === provider) return;
    connected += 1;
  }
  await requireSocialRoom(tenantId, connected);
}

export async function listSocialAccounts(tenantId: string): Promise<SocialAccountView[]> {
  const out: SocialAccountView[] = [];
  for (const provider of ["linkedin", "instagram"] as SocialProvider[]) {
    const snap = await accountRef(tenantId, provider).get();
    const d = snap.exists ? (snap.data() as StoredAccount) : null;
    out.push({ provider, configured: await socialConfigured(provider, tenantId), connected: Boolean(d), name: d?.name ?? null, expiresAt: d?.expiresAt ?? null });
  }
  return out;
}

export async function disconnectSocial(tenantId: string, provider: SocialProvider): Promise<void> {
  await accountRef(tenantId, provider).delete();
}

/**
 * The decrypted token for posting. Instagram long-lived tokens (60 days) are
 * refreshed here when they're more than a day old and within 10 days of
 * running out; LinkedIn tokens simply need reconnecting after 60 days.
 */
export async function socialCredentials(
  tenantId: string,
  provider: SocialProvider,
  fetcher: typeof fetch = fetch,
): Promise<{ accountId: string; token: string; name: string; graphHost: "facebook" | "instagram"; graphVersion: string; apiVersion: string }> {
  const snap = await accountRef(tenantId, provider).get();
  if (!snap.exists) throw new MailerError(`${provider === "linkedin" ? "LinkedIn" : "Instagram"} isn't connected.`);
  const d = snap.data() as StoredAccount;
  if (d.expiresAt && Date.parse(d.expiresAt) < Date.now()) {
    throw new MailerError(`The ${provider === "linkedin" ? "LinkedIn" : "Instagram"} connection has expired — connect it again.`);
  }
  const keys = keysOrThrow();
  let token: string;
  try {
    token = decryptCredential(d.token, binding(tenantId, provider), keys);
  } catch {
    throw new MailerError("The saved connection can't be read (the server's encryption key changed). Connect it again.");
  }
  const dayMs = 24 * 60 * 60 * 1000;
  if (
    provider === "instagram" &&
    (d.graphHost ?? "instagram") === "instagram" &&
    !(await instagramSettings(tenantId)).configId &&
    d.expiresAt &&
    Date.parse(d.expiresAt) - Date.now() < 10 * dayMs &&
    Date.now() - Date.parse(d.refreshedAt) > dayMs
  ) {
    const res = await fetcher(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token })}`);
    const fresh = await readJson(res);
    if (res.ok && typeof fresh.access_token === "string") {
      token = fresh.access_token;
      const { ciphertext } = encryptCredential(token, binding(tenantId, provider), keys);
      await accountRef(tenantId, provider).update({ token: ciphertext, expiresAt: expiry(fresh.expires_in), refreshedAt: new Date().toISOString() });
    }
  }
  const graphVersion = provider === "instagram" ? (await instagramSettings(tenantId)).graphVersion : "";
  const apiVersion = provider === "linkedin" ? (await linkedinSettings(tenantId)).apiVersion : "";
  return { accountId: d.accountId, token, name: d.name, graphHost: d.graphHost ?? "instagram", graphVersion, apiVersion };
}
