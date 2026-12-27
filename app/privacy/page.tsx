import type { Metadata } from "next";

import { SiteShell } from "@/components/layout/site-shell";
import { SectionHeading } from "@/components/ui/section-heading";
import { CookieSettingsButton } from "@/features/analytics/cookie-consent";
import { BUILDER, SITE_NAME } from "@/lib/constants";
import { legalDateLabel, LEGAL_VERSION } from "@/lib/legal";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";

export const metadata: Metadata = {
  title: `Privacy Policy | ${SITE_NAME}`,
  description: `How ${SITE_NAME} collects, uses, and stores personal data.`,
};

interface Section {
  title: string;
  body: string;
}

const GUESTS: Section[] = [
  {
    title: "What we collect",
    body: "When you open a personal invitation link: your name (pre-filled from the link), and whatever you choose to submit — RSVP details (contact info, guest count, meal preference, comments), photos/videos/audio you upload, and any guest book message. We also log basic visit metadata for the invitation link itself (open/visit counts, device and browser type, referral source) to help the host know who's seen their invitation — never used to identify guests beyond their own invitation token.",
  },
  {
    title: "Why we collect it",
    body: "Solely to run the event you're being invited to: to record your RSVP, to display the memories you choose to share on the event's Memory Wall, and to let the host plan logistics (headcount, dietary needs). Nothing here is used for advertising, sold to third parties, or used to build a profile of you across other sites.",
  },
  {
    title: "Where it's stored",
    body: "In a Supabase (PostgreSQL + object storage) project operated for this event. Access is restricted to the event's admin account(s) via authentication — there is no public listing of guest personal details anywhere on the site.",
  },
  {
    title: "Your choices",
    body: "Providing phone/email on the RSVP form is optional. Uploads and guest book entries are entirely optional and go through host moderation before appearing publicly — nothing you submit is shown on the site automatically. You can ask the host to review, correct, or delete any information you've submitted at any time.",
  },
  {
    title: "How long we keep it",
    body: "For as long as the event site remains active, plus a reasonable period afterward for the host to preserve memories, unless you ask for earlier deletion.",
  },
  {
    title: "Requesting a copy or deletion of your data",
    body: "Contact the event host directly (the link that brought you here) or reach the platform operator via WhatsApp — see the link in the footer — and reference the event name and your invitation link.",
  },
];

const MAILER: Section[] = [
  {
    title: "Who is responsible",
    body: `Companies use our Event Mailer to email their employees and other contacts. The company that emailed you decides why and how your data is used; ${SITE_NAME} handles it on that company's instructions. Please contact the company first.`,
  },
  {
    title: "What we hold",
    body: "Your name and email address and, if the company adds them, your phone number, company, department, role, date of birth and joining date. We also keep the company's reason for emailing you, whether you unsubscribed, whether you agreed to be named in public posts, and which emails were sent to you or bounced. We don't track whether you open an email or click a link.",
  },
  {
    title: "What it's used for",
    body: "To send the company's emails, including birthday and work anniversary messages, and to stop emails to people who unsubscribed or whose address doesn't work. If you agreed, the company may also name you in a LinkedIn or Instagram post.",
  },
  {
    title: "Who receives it",
    body: "Google Firebase stores the data and Netlify hosts the site. Resend, or the company's own email provider, delivers the emails. If the company uses \"Write with AI\", its request goes to OpenAI with contacts' names, email addresses and phone numbers replaced by placeholders. If the company connects Claude, the details it asks for go to Anthropic. Some of these suppliers store data outside India and the EU, including in the United States.",
  },
  {
    title: "How long it's kept",
    body: "Until the company deletes you or its account. A company can also have old sending records deleted automatically after 1, 2 or 3 years. If you unsubscribe, your address stays on that company's do-not-email list so it isn't emailed again. An address that bounced or reported spam is kept as a scrambled code, so it stays blocked.",
  },
];

const ACCOUNTS: Section[] = [
  {
    title: "Your account",
    body: "Your name, email address, sign-in details and settings, and which version of our terms you agreed to and when. We use them to run your account and to contact you about it.",
  },
  {
    title: "Payments",
    body: "The plan, amount, date and any phone number you give for the payment. Card, UPI and bank details go to the payment provider shown at checkout; we don't receive them. We keep payment records after an account is closed.",
  },
  {
    title: "Consultation calls",
    body: "Your name, email address, mobile number, the time you chose and what you'd like to talk about. We use them to arrange the call on Google Meet and keep them with the payment record.",
  },
  {
    title: "The chat assistant",
    body: "The assistant on our website is an AI. What you type goes to OpenAI, which writes the reply; OpenAI may keep it for a limited time to prevent abuse. We don't save your messages: they stay in your browser until you close the tab. We keep a scrambled form of your IP address for a day to stop misuse. Card numbers and one-time codes are removed before anything is sent, but please don't type them.",
  },
];

const COOKIES: Section[] = [
  {
    title: "Always on",
    body: "Cookies that keep you signed in, remember the event you're building and let you open private links, plus settings saved in your browser. If you arrive through a referral link, we also keep its code for 30 days so the person who referred you is credited.",
  },
  {
    title: "Only if you accept",
    body: "Microsoft Clarity shows us how people use the site: pages visited, clicks, scrolling, device and browser. It sets its own cookies and sends this to Microsoft. It doesn't load until you accept, and never on the admin dashboards. We ask again after about six months.",
  },
  {
    title: "Content from other sites",
    body: "Some pages show a Google map or load Google fonts, so Google receives your IP address when you open them.",
  },
];

const RIGHTS: Section[] = [
  {
    title: "What you can ask for",
    body: "Depending on the law where you live, you can ask to see, correct, delete or receive a copy of your data, object to how it's used, or take back an agreement you gave. Every campaign and automatic email from the Event Mailer has an unsubscribe link. Posts already published on LinkedIn or Instagram have to be removed there.",
  },
  {
    title: "How to ask",
    body: "Ask the event host or the company that contacted you, or write to us through the Contact Us page. If it's their data, we pass your request on to them. You can also complain to the data protection authority where you live.",
  },
];

const GROUPS: { id: string; heading: string; sections: Section[] }[] = [
  { id: "guests", heading: "If you're invited to an event", sections: GUESTS },
  { id: "event-mailer", heading: "If a company emailed you", sections: MAILER },
  { id: "accounts", heading: "If you have an account", sections: ACCOUNTS },
  { id: "cookies", heading: "Cookies and visitor recordings", sections: COOKIES },
  { id: "rights", heading: "Your rights", sections: RIGHTS },
];

export default function PrivacyPage() {
  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} footerVariant="minimal">
      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <SectionHeading as="h1"
            eyebrow="Your Data"
            title="Privacy Notice"
            description="What we collect, why, and what you can ask us to do with it."
            align="left"
          />
          {GROUPS.map((group) => (
            <section key={group.id} id={group.id} className="mt-12 scroll-mt-28">
              <h2 className="font-display text-2xl text-navy-950">{group.heading}</h2>
              <div className="mt-5 grid gap-6">
                {group.sections.map((section) => (
                  <div key={section.title}>
                    <h3 className="font-display text-lg text-navy-950">{section.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-navy-700/75">{section.body}</p>
                  </div>
                ))}
              </div>
              {group.id === "cookies" ? <CookieSettingsButton className="tap-target mt-4 text-sm font-medium text-navy-950 underline underline-offset-2" /> : null}
            </section>
          ))}
          <p className="mt-12 text-xs text-navy-700/50">
            This site is built and operated by {BUILDER.name}. Questions about this notice can be sent via the Contact
            Us page or the WhatsApp link in the footer. Last updated {legalDateLabel(LEGAL_VERSION)}.
          </p>
        </div>
      </div>
    </SiteShell>
  );
}
