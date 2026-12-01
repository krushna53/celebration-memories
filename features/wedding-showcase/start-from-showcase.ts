import "server-only";

import { startWeddingDraftAction } from "@/features/sacred-garden/actions";
import { cleanDesign } from "@/features/sacred-garden/lib/design";
import { wizardStepHref } from "@/features/start/wizard-steps";
import { updateEvent } from "@/services/events";
import { showcaseSite } from "@/features/wedding-showcase/showcase-sites";

/**
 * "Create your own" from a sample website: starts a fresh wedding draft whose design is that sample (its opening,
 * page design, colours, fonts and sample text; design_config.showcase keeps which sample) and returns where to send
 * the visitor: the wizard's Design step, or back to the gallery if the sample is unknown or could not be applied.
 * Shared by the React button (startFromShowcaseAction) and the plain-HTML samples' form (/wedding/webpages/start).
 */
export async function draftUrlForShowcase(slug: string): Promise<string> {
  const site = showcaseSite(slug);
  if (!site) return "/wedding/webpages";
  const started = await startWeddingDraftAction(null);
  if (!started.success) return "/wedding-websites/create";
  const { id, token } = started.data;
  try {
    const designConfig = cleanDesign({ ...site.form, showcase: site.slug }, id);
    await updateEvent(id, { designConfig });
  } catch (error) {
    // Never send a visitor into a generic editor when a sample could not be applied.
    console.error(`Could not apply wedding website sample "${site.slug}" to draft ${id}:`, error);
    return "/wedding/webpages?error=design";
  }
  return wizardStepHref(token, "design");
}
