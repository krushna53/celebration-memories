import "server-only";

import { graphBase } from "@/lib/instagram-oauth";
import { getSocialCredentials } from "@/services/social-connections";
import { deps, withLink } from "@/services/social-share";

/**
 * Posting to a signed-in user's OWN Instagram (Business/Creator account),
 * with their token from Firebase. Tokens come from Meta's Unified Login and
 * don't expire with the default configuration, so there's no renewal step.
 */

const GRAPH = () => graphBase();

/** The user's Instagram token and account id. */
export async function instagramCredentials(userId: string): Promise<{ token: string; igUserId: string } | { error: string }> {
  const creds = await getSocialCredentials(userId, "instagram");
  if ("error" in creds) return creds;
  return { token: creds.token, igUserId: creds.memberId };
}

async function call(path: string, init: { method?: string; params: Record<string, string> }): Promise<Record<string, unknown>> {
  const url = `${GRAPH()}${path}`;
  const res =
    init.method === "POST"
      ? await deps.fetch(url, { method: "POST", body: new URLSearchParams(init.params), signal: AbortSignal.timeout(20_000) })
      : await deps.fetch(`${url}?${new URLSearchParams(init.params)}`, { signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || body.error) {
    const e = body.error as { message?: string; error_user_msg?: string } | undefined;
    throw new Error(`Instagram API error (HTTP ${res.status})${e?.error_user_msg || e?.message ? `: ${e.error_user_msg ?? e.message}` : ""}`);
  }
  return body;
}

/** Publishes one image post (the page screenshot) with the caption + link. */
export async function postPageToInstagramAs(input: {
  token: string;
  igUserId: string;
  url: string;
  caption: string;
  imageUrl: string;
}): Promise<{ postId: string; url: string | null }> {
  const { token, igUserId } = input;
  // Links in Instagram captions aren't clickable, but the address is still useful to read.
  const caption = withLink(input.caption, input.url).slice(0, 2200);

  const container = await call(`/${igUserId}/media`, { method: "POST", params: { image_url: input.imageUrl, caption, access_token: token } });
  const creationId = String(container.id ?? "");
  if (!creationId) throw new Error("Instagram didn't return a media container id.");

  // Instagram downloads the image itself; wait until it's ready.
  for (let i = 0; i < 8; i++) {
    const status = await call(`/${creationId}`, { params: { fields: "status_code", access_token: token } });
    if (status.status_code === "FINISHED") break;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error("Instagram couldn't process the screenshot. Try again, or check the page loads publicly.");
    }
    await deps.sleep(1500);
  }

  const published = await call(`/${igUserId}/media_publish`, { method: "POST", params: { creation_id: creationId, access_token: token } });
  const postId = String(published.id ?? "");
  let permalink: string | null = null;
  try {
    permalink = (await call(`/${postId}`, { params: { fields: "permalink", access_token: token } })).permalink as string;
  } catch {
    // The post is live either way.
  }
  return { postId, url: permalink };
}
