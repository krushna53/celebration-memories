import { weddingPhotoSlots, type WeddingPhotoSlot } from "@/features/client-access/wedding-fields";
import type { PreviewDraft } from "./model";

/** The editor's work in progress, kept in this browser so leaving the page (or signing in) never loses it. */
export interface StoredWeddingDraft { draft: PreviewDraft; rsvpQuestions: string }

const storageKey = "em-wedding-draft";

export function readStoredWeddingDraft(): StoredWeddingDraft | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey) ?? "null") as StoredWeddingDraft | null;
    return parsed?.draft?.fields && Array.isArray(parsed.draft.schedule) ? parsed : null;
  } catch {
    return null;
  }
}

export function storeWeddingDraft(value: StoredWeddingDraft) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // Private windows and full storage: the editor still works, it just won't remember.
  }
}

export function clearStoredWeddingDraft() {
  try {
    window.localStorage.removeItem(storageKey);
  } catch {}
}

/** The editor's work as the form both save paths read (features/weddings/guided-values.ts). */
export function weddingDraftForm({ draft, rsvpQuestions, artwork, keepArtwork, photos }: DraftInput) {
  const form = new FormData();
  form.append("draft", JSON.stringify({
    ...draft, rsvpConfig: { questions: rsvpQuestions.split("\n").map((label) => label.trim()).filter(Boolean).slice(0, 10)
      .map((label, i) => ({ id: `wedding-${i + 1}`, label, type: "text", required: false, options: [] })) },
  }));
  if (artwork) form.append("artwork", artwork);
  for (const slot of weddingPhotoSlots) if (photos?.[slot]) form.append(slot, photos[slot]);
  if (keepArtwork) form.append("keepArtwork", "true");
  return form;
}

type DraftInput = StoredWeddingDraft & { artwork?: File; keepArtwork: boolean; photos?: Partial<Record<WeddingPhotoSlot, File>> };

async function postWeddingDraft(input: DraftInput, then?: "edit") {
  const response = await fetch(then ? `/api/wedding-draft?then=${then}` : "/api/wedding-draft", { method: "POST", body: weddingDraftForm(input) });
  const result = await response.json().catch(() => ({})) as { next?: string; signedIn?: boolean; error?: string };
  if (!response.ok || !result.next) throw new Error(result.error || "Could not save the invitation.");
  return { next: result.next, signedIn: result.signedIn === true };
}

/** Save the draft as the couple's own (unpublished) invitation and return where to continue: sign-in, then payment. */
export async function saveWeddingDraft(input: DraftInput) {
  return (await postWeddingDraft(input)).next;
}

/**
 * "Save draft": the same save, without heading to payment. Signed in, it's already in their account (stay put);
 * signed out, `next` is sign-in, which then opens their saved invitation in the editor with everything filled in.
 */
export async function saveWeddingDraftForLater(input: DraftInput) {
  return postWeddingDraft(input, "edit");
}
