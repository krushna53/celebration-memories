import type { EventRecord } from "@/types/event";

export const eventFields = [
  { key: "eventTitle", label: "Event title", required: true },
  { key: "honoreeName", label: "Names shown in guest tools", required: true },
  { key: "hostedBy", label: "Hosted by", required: true },
  { key: "shortDescription", label: "Event summary", multiline: true },
  { key: "wishMessage", label: "Welcome message", multiline: true },
  { key: "venueName", label: "Venue name" },
  { key: "venueAddress", label: "Venue address" },
  { key: "mapsUrl", label: "Google Maps directions URL", type: "url" },
  { key: "dressCode", label: "Dress code", multiline: true },
  { key: "additionalNotes", label: "Additional notes", multiline: true },
] as const;

export const ceremonyFields = [
  ["Title", "Ceremony name"],
  ["Time", "Date and time as shown to guests"],
  ["Venue", "Venue"],
  ["Details", "Ceremony details"],
] as const;

export type ClientEditableEvent = Pick<EventRecord,
  typeof eventFields[number]["key"] | "id" | "templateSlug" | "timezone" | "startAt" | "endAt" |
  "publicRsvpEnabled" | "publicMemoriesEnabled" | "updatedAt" | "designConfig"
>;
