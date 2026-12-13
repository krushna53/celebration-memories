import "server-only";

import { createHash } from "node:crypto";
import { PUNJABI_DEMO_SLUG, PUNJABI_TEMPLATE } from "@/features/client-access/wedding-fields";
import { getClientUser } from "@/features/client-access/server";
import { readWeddingPreview } from "@/features/wedding-preview/model";
import { readPreviewToken } from "@/features/wedding-preview/share";
import type { CashfreeEnvironment } from "@/lib/cashfree";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { mapEvent, type EventRow } from "@/services/events";

export const weddingPublicationPrice = { amountPaise: 49_900, currency: "INR" } as const;

/** Resolve ownership and the approved preview together before any Cashfree order can be created. */
export async function prepareWeddingPublication(approvalToken: string, environment: CashfreeEnvironment) {
  const user = await getClientUser();
  if (!user) return { error: "Verify your email before continuing to payment." };

  const testEmail = process.env.WEDDING_PUBLICATION_TEST_EMAIL?.trim().toLowerCase();
  if (environment === "sandbox" && user.email?.toLowerCase() !== testEmail) {
    return { error: "This email is not authorized for sandbox checkout." };
  }

  let query = supabaseAdmin().from("events").select("*")
    .eq("slug", PUNJABI_DEMO_SLUG)
    .eq("template_slug", PUNJABI_TEMPLATE)
    .eq("status", "active")
    .eq("page_status", "published");
  if (environment === "production") query = query.eq("owner_user_id", user.id);
  const { data, error } = await query.maybeSingle<EventRow>();

  if (error) return { error: "Wedding ownership could not be verified. Try again." };
  if (!data) return { error: "Only the verified wedding owner can approve publication." };

  const approved = readPreviewToken(data.slug, approvalToken);
  if (!approved) return { error: "This approval has expired. Return to the editor and approve the current preview." };

  const event = mapEvent(data);
  const { preview } = readWeddingPreview(event, approved);
  const interval = Math.max(0, Date.parse(event.endAt) - Date.parse(event.startAt));
  const design = { ...preview.designConfig };
  delete design.localPreviewArtwork;

  return {
    publication: {
      eventId: event.id,
      eventVersion: event.updatedAt,
      customerUserId: user.id,
      environment,
      mayPublish: environment === "production",
      customerEmail: user.email!,
      approvalHash: createHash("sha256").update(approvalToken).digest("hex"),
      ...weddingPublicationPrice,
      snapshot: {
        design,
        venueName: preview.venueName,
        venueAddress: preview.venueAddress,
        mapsUrl: preview.mapsUrl,
        mapsEmbedUrl: preview.mapsEmbedUrl,
        wishMessage: preview.wishMessage,
        dressCode: preview.dressCode,
        additionalNotes: preview.additionalNotes,
        startAt: preview.startAt,
        endAt: new Date(Date.parse(preview.startAt) + interval).toISOString(),
      },
    },
  };
}
