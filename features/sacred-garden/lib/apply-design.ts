import "server-only";

import { cleanDesign } from "@/features/sacred-garden/lib/design";
import { SEGMENT_COPY } from "@/lib/event-segment";
import { isReservedSlug, isValidSlug, RESERVED_SLUG_MESSAGE } from "@/lib/slug";
import { DEFAULT_EVENT_TIMEZONE, zonedInputValueToUtcIso } from "@/lib/timezone";
import { updateEvent } from "@/services/events";
import { assertTemplateAllowed } from "@/services/template-access";
import type { EventRecord } from "@/types/event";

const TEMPLATE = "sacred-garden";
/** Hours a wedding without an end time is assumed to last (for "has it ended?" checks). */
const DEFAULT_HOURS = 5;

/**
 * Checks `form` and saves it on `event`: the whole design in design_config,
 * plus the names, date, venue and dress code in the event's own columns.
 * - `wizard`: a draft being set up (also marks it a wedding website with a default length, and sets its link);
 * - `live`: an event edited from the dashboard, whose title, goals and end time (moved with the start) are kept;
 * - `guided`: a website paid for on its own. Its link stays in the design as a suggestion, because the
 *   couple choose the real one when they publish (publish_guided_wedding), and it needs both names.
 * Returns what the couple must fix, or null once saved. The caller has checked they may edit the event.
 */
export async function applyDesign(event: EventRecord, form: unknown, mode: "wizard" | "live" | "guided"): Promise<string | null> {
  const design = cleanDesign(form, event.id);
  if (mode === "guided" && (!design.groom || !design.bride)) return "Add both names first.";
  const groom = design.groom || "Groom";
  const bride = design.bride || "Bride";
  const date = design.date ?? "";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date)) return "Pick the wedding date and time.";
  const startAt = zonedInputValueToUtcIso(date, event.timezone || DEFAULT_EVENT_TIMEZONE);
  if (Number.isNaN(new Date(startAt).getTime())) return "Pick the wedding date and time.";
  const slug = mode === "guided" ? "" : (design.slug ?? "").toLowerCase();
  if (slug && isReservedSlug(slug)) return RESERVED_SLUG_MESSAGE;
  if (slug && !isValidSlug(slug)) return "Use 3–80 small letters, numbers or single dashes for the link, for example kabir-aditi.";

  await assertTemplateAllowed(event.id, TEMPLATE, event.templateSlug);
  const length = mode === "live" ? Math.max(0, Date.parse(event.endAt) - Date.parse(event.startAt)) : DEFAULT_HOURS * 60 * 60 * 1000;
  await updateEvent(event.id, {
    category: "wedding",
    templateSlug: TEMPLATE,
    honoreeName: `${groom} & ${bride}`,
    startAt,
    endAt: new Date(Date.parse(startAt) + length).toISOString(),
    venueName: design.venueName || null,
    venueAddress: design.venueAddress || null,
    dressCode: design.dress || null,
    designConfig: design,
    ...(slug && slug !== event.slug ? { slug } : {}),
    ...(mode === "wizard"
      ? {
          eventTitle: event.category === "wedding" && event.eventTitle !== SEGMENT_COPY.family.draftEventTitle ? event.eventTitle : "Wedding",
          hasEndTime: false,
          wizardGoals: Array.from(new Set([...(event.wizardGoals ?? []), "website"])),
        }
      : {}),
    ...(mode === "guided" ? { eventTitle: `${groom} & ${bride} Wedding`, hasEndTime: false } : {}),
  });
  return null;
}
