import { BUILT_IN_FIELDS, DEFAULT_FIELD_LABELS, MAX_QUESTIONS, QUESTION_TYPE_LABELS, QUESTION_TYPES, REQUIRABLE_FIELDS } from "@/lib/rsvp-config";
import { DEFAULT_EVENT_TIMEZONE } from "@/lib/timezone";

/**
 * What it takes to create a wedding page, described from the rules the
 * website actually enforces: applyDesign() in features/sacred-garden/actions.ts
 * (names, date, link), lib/slug.ts (link format), lib/rsvp-config.ts (RSVP form)
 * and the publish paths (activate_free_event / paid plan). Keep in step with
 * those when they change.
 */

export interface FieldRequirement {
  field: string;
  label: string;
  rule: string;
}

export function weddingCreationRequirements(siteUrl: string) {
  return {
    account: {
      required: true,
      reason: "Saving a draft, previewing and publishing need an EveryMoment account. Browsing templates does not.",
      signUpUrl: `${siteUrl}/login`,
    },
    required: [
      { field: "groom", label: "Groom's name", rule: "Plain text, up to 5,000 characters." },
      { field: "bride", label: "Bride's name", rule: "Plain text, up to 5,000 characters." },
      {
        field: "date",
        label: "Wedding date and start time",
        rule: `Local date and time as YYYY-MM-DDTHH:mm, in the event's timezone (default ${DEFAULT_EVENT_TIMEZONE}).`,
      },
    ] satisfies FieldRequirement[],
    optional: [
      { field: "templateId", label: "Design", rule: "One of the ids from list_wedding_templates. Defaults to Sacred Garden." },
      { field: "groomParents", label: "Line under the groom's name", rule: "e.g. S/O Mrs. … and Mr. …" },
      { field: "brideParents", label: "Line under the bride's name", rule: "e.g. D/O Mrs. … and Mr. …" },
      { field: "blessing", label: "Blessing line", rule: "e.g. ॥ श्री गणेशाय नमः ॥" },
      { field: "welcome", label: "Welcome message", rule: "Plain text." },
      { field: "venueName", label: "Venue name", rule: "Plain text." },
      { field: "venueAddress", label: "Venue address", rule: "Plain text. Also used for the map." },
      { field: "dress", label: "Dress code", rule: "Plain text." },
      { field: "gifts", label: "Gift note", rule: "Plain text." },
      { field: "hashtag", label: "Wedding hashtag", rule: "Letters and digits only, e.g. #KabirAndAditi." },
      {
        field: "slug",
        label: "Web address",
        rule: `3–80 lowercase letters, numbers or single dashes; the page lives at ${siteUrl}/events/<slug>. Must not already be taken.`,
      },
    ] satisfies FieldRequirement[],
    functions: {
      supported: true,
      format: "A list of functions (Haldi, Mehendi, Sangeet, Wedding, Reception…), each a display time and a name, shown in order as the page's schedule.",
      limits: "Each function has only a time label and a name. A separate date, venue or description per function is not supported yet — put those details in the welcome message instead.",
    },
    rsvp: {
      builtInFields: BUILT_IN_FIELDS.map((field) => ({ field, label: DEFAULT_FIELD_LABELS[field], canBeRequired: REQUIRABLE_FIELDS.includes(field) })),
      alwaysAsked: ["Full name", "Attending: Yes / No, plus Maybe unless the host turns it off"],
      customQuestions: { max: MAX_QUESTIONS, types: QUESTION_TYPES.map((type) => ({ type, label: QUESTION_TYPE_LABELS[type] })) },
    },
    publishing: {
      rule: "A draft is private until it is published. Each verified account can publish one event free; further events need a paid plan bought on the EveryMoment website.",
      manageUrl: `${siteUrl}/admin`,
    },
    notAvailableInChatGpt: ["Uploading photos, videos or music", "Fonts and colours", "Guest lists and invitations", "Viewing RSVP responses", "Payments"],
    websiteUrl: `${siteUrl}/wedding-websites/create`,
  };
}
