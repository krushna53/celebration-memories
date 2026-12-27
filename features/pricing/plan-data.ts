import { VIDEO_TOKEN_PACKS } from "@/lib/video-tokens";

/** Event plan details for the pricing page and the website assistant. What checkout charges is in lib/event-plans.ts. */
export const EVENT_PLAN_CARDS = [
  { name: "Free", price: "₹0", usd: "$0", guests: "50 guests", storage: "250 MB", team: "Owner only", plan: null },
  { name: "Celebration", price: "₹999", usd: "$15", guests: "300 guests", storage: "5 GB", team: "3 team members", plan: "celebration" },
  { name: "Studio", price: "₹2,499", usd: "$35", guests: "1,000 guests", storage: "25 GB", team: "10 team members", plan: "studio" },
  {
    name: "Corporate Event",
    price: "₹4,999",
    usd: "$69",
    guests: "2,000 attendees",
    storage: "50 GB",
    team: "20 team members",
    plan: "corporate",
    extras: ["Check-in desk for your team", "Printable event report", "\"Powered by\" your business"],
  },
] as const;

/**
 * For anyone running events for others — wedding planners, agencies,
 * corporate events teams. Sold by enquiry until subscription checkout
 * exists; branding itself (/admin/branding) works on every account today.
 */
export const ORGANISER_PLANS = [
  {
    name: "Organiser Starter",
    price: "₹1,999 / month",
    annual: "or ₹19,999 / year",
    features: ["5 active events", "300 guests per event", "Your logo and \"Powered by\" on every event", "Client logins, check-in desk, event report", "10 GB shared storage"],
  },
  {
    name: "Organiser Pro",
    price: "₹4,999 / month",
    annual: "or ₹49,999 / year",
    features: ["20 active events", "1,000 guests per event", "Your brand in your clients' dashboard too", "Everything in Starter", "50 GB shared storage · priority WhatsApp support"],
    highlight: true,
  },
  {
    name: "White-label",
    price: "From ₹1,50,000 / year",
    annual: "custom volume",
    features: ["EveryMoment branding removed", "Your own domain", "Custom event and guest limits", "Dedicated support"],
  },
];

export const ADD_ONS = [
  ...VIDEO_TOKEN_PACKS.map((p) => ({ name: `${p.tokens} video tokens`, price: `₹${p.priceInr.toLocaleString("en-IN")}` })),
  { name: "AI host on the event site", price: "₹999 per event" },
  { name: "Extra storage", price: "₹99 per 10 GB / month" },
];
