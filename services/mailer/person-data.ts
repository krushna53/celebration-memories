import "server-only";

import type { SocialPost, SocialProvider } from "@/lib/mailer/social";
import { ERASED_NAME, type PersonExport, type PersonKeys } from "@/lib/mailer/privacy";
import { mailerFirestore, mailerTenantDoc } from "@/services/mailer-firestore";
import { removeSocialCard } from "@/services/mailer/social-card";

/**
 * One person's data outside the main Mailer document (live mode):
 *   announcementLog   one document per (recipient, colleague celebrated)
 *   socialPosts       birthday / anniversary posts, with a public card image
 * Erasing can safely run again, so a failure half-way is fixed by retrying.
 */

const logCol = (tenantId: string) => mailerTenantDoc(tenantId).collection("announcementLog");
const postsCol = (tenantId: string) => mailerTenantDoc(tenantId).collection("socialPosts");

type Snap = FirebaseFirestore.QueryDocumentSnapshot;

async function logDocs(tenantId: string, person: PersonKeys) {
  const find = async (field: string, op: "==" | "array-contains", values: Iterable<string>) => {
    const snaps = await Promise.all([...values].map((v) => logCol(tenantId).where(field, op, v).get()));
    return snaps.flatMap((s) => s.docs);
  };
  const [received, about] = await Promise.all([find("recipientEmail", "==", person.emails), find("celebrantIds", "array-contains", person.ids)]);
  return { received, about };
}

async function postDocs(tenantId: string, person: PersonKeys): Promise<Snap[]> {
  const snaps = await Promise.all([...person.ids].map((id) => postsCol(tenantId).where("celebrantIds", "array-contains", id).get()));
  return [...new Map(snaps.flatMap((s) => s.docs).map((d) => [d.id, d])).values()];
}

const removePostCards = (tenantId: string, post: SocialPost) =>
  Promise.all([post.imageUrl, ...(["linkedin", "instagram"] as SocialProvider[]).map((n) => post.images?.[n])].map((url) => removeSocialCard(tenantId, url)));

const liveLinks = (post: SocialPost) =>
  Object.entries(post.targets ?? {}).flatMap(([network, t]) => (t?.status === "posted" ? [t.url || `${network === "linkedin" ? "LinkedIn" : "Instagram"} post of ${post.date}`] : []));

export async function erasePersonFromLogs(tenantId: string, person: PersonKeys): Promise<{ found: boolean; livePosts: string[] }> {
  const { received, about } = await logDocs(tenantId, person);
  const posts = await postDocs(tenantId, person);

  // Merged per document: someone can be both the reader and one of the people celebrated.
  const logs = new Map([...received, ...about].map((d) => [d.id, d]));
  const all = [...logs.values()];
  for (let i = 0; i < all.length; i += 400) {
    const batch = mailerFirestore().batch();
    for (const d of all.slice(i, i + 400)) {
      const mine = person.emails.has(String(d.get("recipientEmail") ?? ""));
      const ids = (d.get("celebrantIds") as string[] | undefined) ?? [];
      const names = (d.get("celebrantNames") as string[] | undefined) ?? [];
      const others = ids.some((id) => !person.ids.has(id));
      // Kept (without the person) while an email is on its way — the send still writes its result here — or
      // when it also stops a colleague from being emailed twice.
      if (d.get("status") === "sending" || (!mine && others)) {
        batch.update(d.ref, {
          key: "",
          celebrantNames: names.map((n, k) => (person.ids.has(ids[k] ?? "") ? ERASED_NAME : n)),
          ...(mine ? { recipientEmail: "" } : {}),
        });
      } else batch.delete(d.ref);
    }
    await batch.commit();
  }

  const livePosts: string[] = [];
  for (const d of posts) {
    const post = d.data() as SocialPost;
    livePosts.push(...liveLinks(post));
    const started = Object.values(post.targets ?? {}).some((t) => t?.status === "posted" || t?.status === "posting");
    if (post.status === "draft" && !started) {
      // Drawn again without them when the Social posts page next opens that day.
      await d.ref.delete();
    } else {
      await d.ref.set({
        ...post,
        celebrantNames: post.celebrantNames.map((n, k) => (person.ids.has(post.celebrantIds[k] ?? "") ? ERASED_NAME : n)),
        caption: "",
        captions: {},
        imageUrl: null,
        images: {},
        updatedAt: new Date().toISOString(),
      });
    }
    await removePostCards(tenantId, post);
  }
  return { found: all.length > 0 || posts.length > 0, livePosts };
}

/**
 * Deletes announcement-log rows and unposted social drafts (with their cards)
 * from before `cutoff`. Published posts stay on record: their links are needed
 * if someone asks for the post to be taken down. False when there's more to do
 * — the next run carries on.
 */
export async function expireLogs(tenantId: string, cutoff: string): Promise<boolean> {
  let done = false;
  for (let round = 0; round < 5 && !done; round += 1) {
    const { docs } = await logCol(tenantId).where("date", "<", cutoff).limit(400).get();
    const batch = mailerFirestore().batch();
    for (const d of docs) batch.delete(d.ref);
    if (docs.length) await batch.commit();
    done = docs.length < 400;
  }
  const { docs: posts } = await postsCol(tenantId).where("date", "<", cutoff).get();
  for (const d of posts) {
    const post = d.data() as SocialPost;
    if (Object.values(post.targets ?? {}).some((t) => t?.status === "posted" || t?.status === "posting")) continue;
    await d.ref.delete();
    await removePostCards(tenantId, post);
  }
  return done;
}

/** The person's rows for their export — never a colleague's name or address. */
export async function exportPersonFromLogs(tenantId: string, person: PersonKeys): Promise<Pick<PersonExport, "automaticEmails" | "socialPosts">> {
  const [{ received, about }, posts] = await Promise.all([logDocs(tenantId, person), postDocs(tenantId, person)]);
  const row = (d: Snap, role: "recipient" | "celebrated") => ({
    type: String(d.get("automationType") ?? ""),
    occasionDate: String(d.get("date") ?? ""),
    status: String(d.get("status") ?? ""),
    at: String(d.get("at") ?? ""),
    role,
  });
  return {
    automaticEmails: [...received.map((d) => row(d, "recipient")), ...about.map((d) => row(d, "celebrated"))],
    socialPosts: posts.map((d) => {
      const post = d.data() as SocialPost;
      return { type: post.kind, date: post.date, status: post.status, links: liveLinks(post) };
    }),
  };
}
