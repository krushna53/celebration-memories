import { otherDesignsHref, weddingDesignsHref } from "@/features/weddings/preview-catalog";
import { BUILDER, SITE_NAME } from "@/lib/constants";
import { editUnlockPriceLabel, weddingPublicationPriceLabel } from "@/lib/wedding-publication";

/**
 * Words for /about and /faq. These two pages are where people, Google and AI
 * search tools look up plain facts about EveryMoment, so state only what is
 * live, and keep prices coming from the shared price constants.
 */
export interface FaqGroup {
  id: string;
  heading: string;
  faqs: { q: string; a: string }[];
}

export const FAQ_GROUPS: readonly FaqGroup[] = [
  {
    id: "basics",
    heading: "The basics",
    faqs: [
      {
        q: `What is ${SITE_NAME}?`,
        a: `${SITE_NAME} is a website for making digital invitations and event pages. You get one link with the date, venue map, schedule, photos and an RSVP form. Guests open it in their phone's browser, and after the event they can add photos, videos, voice messages and wishes.`,
      },
      {
        q: "Which occasions can I use it for?",
        a: "Weddings, birthdays, anniversaries, baby showers, retirements, reunions, workshops, corporate events and memorials.",
      },
      {
        q: `Who runs ${SITE_NAME}?`,
        a: `${SITE_NAME} is built and operated by ${BUILDER.name}, which is also the name you'll see on your card or bank statement when you pay.`,
      },
    ],
  },
  {
    id: "guests",
    heading: "For guests",
    faqs: [
      {
        q: "Do guests need to download an app?",
        a: "No. An invitation is a web page. Tap the link and it opens in the browser.",
      },
      {
        q: "Do guests need an account to RSVP?",
        a: "Not with a personal invitation link, which already knows who they are. If the host shares one public link instead, guests may be asked for a phone number or a quick sign-in so that replies stay genuine.",
      },
      {
        q: "Can I change my RSVP?",
        a: "Yes. Open your personal link again and update your answer. The host's totals follow.",
      },
    ],
  },
  {
    id: "hosts",
    heading: "For hosts",
    faqs: [
      {
        q: "How do I send the invitation on WhatsApp?",
        a: `Copy the link into any chat, or add your guest list and ${SITE_NAME} writes a message for each guest with their own link. You send it from your own WhatsApp.`,
      },
      {
        q: "Can I see who has opened the invitation?",
        a: "Yes, if you send personal links. Your guest list shows who has opened theirs and who has replied.",
      },
      {
        q: "We've already printed our cards. Can I still use it?",
        a: "Yes. Upload a photo of the card and we read the names, date and venue from it. You check the details before the page goes live.",
      },
      {
        q: "Can I change the details later?",
        a: `Yes. Everyone who opens the link sees the latest version. Your included editing time is shown in your account, and you can reopen editing after that for ${editUnlockPriceLabel}.`,
      },
    ],
  },
  {
    id: "prices",
    heading: "Prices and payment",
    faqs: [
      {
        q: "Is there a free plan?",
        a: "Yes. The Free plan covers one event with up to 50 guests. You can also build a page and see it before paying for a larger plan.",
      },
      {
        q: "How much does a wedding invitation design cost?",
        a: `Publishing a design from the wedding gallery costs ${weddingPublicationPriceLabel}. Plans for longer guest lists and more storage are on the pricing page.`,
      },
      {
        q: "Will I be charged again automatically?",
        a: "Not for per-event plans. You pay once for one event, and it includes 12 months of access with no auto-renewal.",
      },
    ],
  },
  {
    id: "privacy",
    heading: "Privacy",
    faqs: [
      {
        q: "Will my event show up on Google?",
        a: "Only if you choose to list it publicly. For link-only events we ask search engines not to show the page. Anyone who has the link can still open it.",
      },
      {
        q: "Who can see the photos guests add?",
        a: "Nothing guests upload appears on the event page until the host approves it.",
      },
    ],
  },
];

export const ALL_FAQS = FAQ_GROUPS.flatMap((group) => group.faqs);

export const ABOUT_SECTIONS: readonly { heading: string; body: string }[] = [
  {
    heading: "What we make",
    body: "A digital invitation that does more than announce the date. One link holds every function, the maps, the dress code, your photos and the RSVP. After the celebration, the same link collects everyone's photos, videos and voice messages.",
  },
  {
    heading: "Made for Indian celebrations",
    body: "An Indian wedding is several events, often at several venues, with guests from three generations. So each function has its own time and place, replies ask for adults, children and meals, and everything is shared the way families already talk: on WhatsApp.",
  },
  {
    heading: "Easy for every guest",
    body: "No app to install and no password to remember. If a grandparent can open a WhatsApp link, they can open your invitation.",
  },
  {
    heading: "Your event stays yours",
    body: "You decide whether your page is listed publicly or shared by link only, and you approve what guests upload before anyone else sees it.",
  },
];

export const ABOUT_LINKS: readonly { href: string; label: string; text: string }[] = [
  { href: weddingDesignsHref, label: "Wedding invitation designs", text: "Punjabi, Rajasthani, Gujarati, Bengali, Maharashtrian, Telugu, South Indian, Christian and modern." },
  { href: "/wedding-invitation-website", label: "Wedding invitation websites", text: "What's included, how it works and what it costs." },
  { href: "/online-rsvp", label: "Online RSVP", text: "Headcount, meals and your own questions in one list." },
  { href: otherDesignsHref, label: "Sample event pages", text: "Birthdays, reunions and workshops you can open on your phone." },
  { href: "/corporate", label: "Corporate events", text: "Invitations, check-in and an event report for organisers." },
  { href: "/pricing", label: "Pricing", text: "Per-event and organiser plans, in rupees." },
];
