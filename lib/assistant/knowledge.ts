import { ADD_ONS, EVENT_PLAN_CARDS, ORGANISER_PLANS } from "@/features/pricing/plan-data";
import { LANDING_PAGES } from "@/features/seo/landing-pages";
import { ABOUT_SECTIONS, ALL_FAQS } from "@/features/seo/site-pages";
import { REEL_EDIT_DAYS, reelPriceLabel, REELS, reelsHref } from "@/lib/ai-wedding-reels";
import { CONSULTATION_PLANS, consultationPrice, type ConsultationPlanId } from "@/lib/consultations";
import { FAQ_ENTRIES } from "@/lib/faq-content";
import { MAILER_PLANS } from "@/lib/mailer/plans";
import { editUnlockPriceLabel, weddingPublicationPriceLabel } from "@/lib/wedding-publication";

/**
 * Everything the assistant may say about EveryMoment, cut into short passages.
 * They're built from the same constants as the public pages and the checkouts,
 * so a price or answer changed there is changed here on the next deploy.
 */
export interface Passage {
  title: string;
  text: string;
}

const MAILER_PASSAGES = (): Passage[] => [
  {
    title: "Event Mailer (email campaigns): what it does",
    text: "Event Mailer lets a business send festival greetings, event invitations and company news to clients and employees. It has ready-made templates, AI first drafts, contact lists with CSV import, automatic birthday and work anniversary emails, a company holiday calendar and drafts for LinkedIn and Instagram posts. Every campaign has an unsubscribe link. A campaign can reach at most 300 people at a time.",
  },
  {
    title: "Event Mailer prices",
    text: MAILER_PLANS.filter((p) => p.onSale).map((p) => `${p.label}: ₹${p.priceInr} a month, up to ${p.maxContacts} contacts and ${p.emailsPerMonth} emails a month.`).join(" ") + " You pay for one month at a time and it doesn't renew by itself.",
  },
  {
    title: "Event Mailer: do I need a Resend account?",
    text: "No. On the Free, Team and Business plans EveryMoment sends the emails and pays for the sending service. Customers don't buy or set up Resend. They need an email address on their own company domain and must add a few DNS records, because Gmail, Yahoo or Outlook addresses can't be used as the sender.",
  },
];

export function buildKnowledge(): Passage[] {
  const plans = EVENT_PLAN_CARDS.map((p): Passage => ({
    title: `${p.name} event plan`,
    text: `${p.name}: ${p.price}${p.plan ? " once for one event, with 12 months of access and no auto-renewal" : " for one event per account"}. Includes ${p.guests}, ${p.storage} storage, ${p.team.toLowerCase()}${"extras" in p ? `, ${p.extras.join(", ")}` : ""}. Every plan includes an event page, RSVP, schedule and photo memories.`,
  }));
  const organisers = ORGANISER_PLANS.map((p): Passage => ({
    title: `${p.name} plan for event organisers and agencies`,
    text: `${p.price}, ${p.annual}. ${p.features.join(". ")}. Set up by talking to us, not bought online.`,
  }));
  const calls = (Object.keys(CONSULTATION_PLANS) as ConsultationPlanId[]).map((id): Passage => {
    const p = CONSULTATION_PLANS[id];
    return { title: `Consultation: ${p.name}`, text: `${consultationPrice(id)} for a ${p.minutes}-minute one-to-one Google Meet call. ${p.summary} Includes: ${p.includes.join("; ")}. Pick a time and pay at /consultation; the Meet link comes by email.` };
  });
  const pages = LANDING_PAGES.flatMap((page): Passage[] => [
    { title: page.linkLabel, text: `${page.intro} ${page.steps.map((s, i) => `Step ${i + 1}: ${s.title}. ${s.body}`).join(" ")}` },
    ...page.sections.map((s) => ({ title: `${page.linkLabel}: ${s.heading}`, text: s.body })),
    ...page.faqs.map((f) => ({ title: f.q, text: f.a })),
  ]);
  return [
    ...ABOUT_SECTIONS.map((s): Passage => ({ title: s.heading, text: s.body })),
    ...ALL_FAQS.map((f): Passage => ({ title: f.q, text: f.a })),
    ...plans,
    ...organisers,
    { title: "Add-ons", text: `${ADD_ONS.map((a) => `${a.name}: ${a.price}`).join(". ")}. Ask us to add them.` },
    { title: "Wedding invitation design price", text: `Publishing a wedding design costs ${weddingPublicationPriceLabel}. You can customise and preview it before paying. Reopening editing after the included time costs ${editUnlockPriceLabel}.` },
    ...MAILER_PASSAGES(),
    ...calls,
    { title: "How paying works", text: "Payments are made on Cashfree's secure payment page by UPI, card or net banking, in Indian rupees. EveryMoment never sees card or UPI details, and nobody from EveryMoment will ask for a card number, PIN or OTP in a chat. Krushna Web Works is the name on the bank statement." },
    { title: "AI 3D wedding reels", text: `Ready-made vertical animated wedding films, ${reelPriceLabel} each, paid once. Places: ${REELS.map((r) => r.title).join(", ")}. The couple edits the names, functions, dates, times, venues and lines in English, Hindi or another language, with a free preview, then pays and downloads an MP4. Details can be changed for ${REEL_EDIT_DAYS} days. The animated couple is the same for everyone; it does not look like the customer. Choose one at ${reelsHref}.` },
    { title: "Refunds and cancelling", text: "A paid plan that hasn't been used can be refunded in full within 7 days. Once a site has been published and shared it generally can't be, but genuine errors and duplicate charges are refunded. An Event Mailer plan can be refunded within 7 days if no emails were sent. A consultation can be refunded or moved up to 24 hours before it starts. The full policy is at /refund-policy. A person has to handle refunds." },
    ...FAQ_ENTRIES.map((f): Passage => ({ title: `In the host dashboard: ${f.question}`, text: f.answer })),
    ...pages,
  ];
}

/** Plain word matching, for when embeddings aren't available. */
export function keywordScores(query: string, passages: Passage[]): number[] {
  const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}\p{M}]{3,}/gu) ?? []);
  const wanted = [...words(query)];
  const sets = passages.map((p) => ({ title: words(p.title), text: words(p.text) }));
  // A word found in few passages says more than one found everywhere.
  const weight = new Map(wanted.map((w) => [w, Math.log(1 + passages.length / (1 + sets.filter((s) => s.title.has(w) || s.text.has(w)).length))]));
  return sets.map((s) => wanted.reduce((sum, w) => sum + (weight.get(w) ?? 0) * ((s.title.has(w) ? 2 : 0) + (s.text.has(w) ? 1 : 0)), 0));
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i] ?? 0;
    dot += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

export function topPassages(passages: Passage[], scores: number[], count: number): Passage[] {
  return passages.map((passage, i) => ({ passage, score: scores[i] ?? 0 })).filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score).slice(0, count).map((p) => p.passage);
}
