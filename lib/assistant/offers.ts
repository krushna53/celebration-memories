import { CONSULTATION_PLANS, consultationPrice, type ConsultationPlanId } from "@/lib/consultations";
import { EVENT_PLANS, type EventPlan } from "@/lib/event-plans";
import { mailerPlan, type MailerPlanId } from "@/lib/mailer/plans";
import { weddingPublicationPriceLabel } from "@/lib/wedding-publication";
import { weddingDesignsHref } from "@/features/weddings/preview-catalog";

/**
 * What the assistant can put a button under. The model only ever picks an id:
 * the name, price and address always come from here, so nothing typed into the
 * chat can change a price or send someone to another site. Paying happens on
 * the site's own checkout pages, never in the chat.
 */
export interface AssistantOffer {
  id: string;
  title: string;
  price: string;
  note: string;
  button: string;
  href: string;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

const eventPlan = (plan: EventPlan, note: string): AssistantOffer => ({
  id: `plan_${plan}`, title: `${EVENT_PLANS[plan].name} plan`, price: rupees(EVENT_PLANS[plan].amountPaise), note, button: "Go to checkout", href: `/account/billing?plan=${plan}`,
});
const mailer = (plan: MailerPlanId): AssistantOffer => {
  const p = mailerPlan(plan);
  return {
    id: `mailer_${plan}`, title: `Event Mailer ${p.label}`, price: `${rupees(p.priceInr * 100)} a month`,
    note: `${p.maxContacts.toLocaleString("en-IN")} contacts, ${p.emailsPerMonth.toLocaleString("en-IN")} emails a month`, button: "Choose this plan", href: "/admin/mailer?view=plan",
  };
};
const call = (plan: ConsultationPlanId): AssistantOffer => ({
  id: `call_${plan}`, title: CONSULTATION_PLANS[plan].name, price: consultationPrice(plan),
  note: `${CONSULTATION_PLANS[plan].minutes} minutes on Google Meet`, button: "Pick a time", href: `/consultation?plan=${plan}`,
});

const OFFERS: readonly AssistantOffer[] = [
  { id: "start_free", title: "Build your event page", price: "Free to start", note: "One event, up to 50 guests", button: "Start free", href: "/start" },
  { id: "wedding_design", title: "Wedding invitation website", price: weddingPublicationPriceLabel, note: "Preview any design first, pay when you publish", button: "See the designs", href: weddingDesignsHref },
  eventPlan("celebration", "300 guests, 5 GB, 12 months"),
  eventPlan("studio", "1,000 guests, 25 GB, 12 months"),
  eventPlan("corporate", "2,000 attendees, check-in desk, 12 months"),
  mailer("team"),
  mailer("business"),
  call("starter"),
  call("together"),
  call("business"),
];

/** `mailerReady` is false while EveryMoment can't send for customers, so a plan that wouldn't work is never offered. */
export function assistantOffers(mailerReady: boolean): AssistantOffer[] {
  return OFFERS.filter((offer) => mailerReady || !offer.id.startsWith("mailer_"));
}
