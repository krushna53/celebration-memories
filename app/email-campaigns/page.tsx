import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Bot, CakeSlice, CalendarHeart, Check, PenLine, Share2, ShieldCheck, Users, type LucideIcon } from "lucide-react";

import { SiteShell } from "@/components/layout/site-shell";
import { Button } from "@/components/ui/button";
import { PLATFORM_NAV_LINKS } from "@/features/platform/platform-marketing-content";
import { WalkthroughVideo } from "@/features/platform/walkthrough-video";
import { MailerPlanButton } from "@/features/platform/mailer-plan-button";
import { SITE_URL } from "@/lib/constants";
import { MAILER_PLANS } from "@/lib/mailer/plans";
import { BUSINESS_HOME_PATH } from "@/lib/signup-role";

const TITLE = "Email Campaigns for Your Business | EveryMoment";
const DESCRIPTION =
  "Send festival greetings, event invitations and company news to clients and employees, with birthday and work anniversary emails that go out by themselves.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/email-campaigns` },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/email-campaigns` },
};

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: PenLine,
    title: "Ready-made emails",
    body: "Start from a Diwali, New Year, invitation or announcement template, add your logo and colours, or let AI write the first draft.",
  },
  {
    icon: Users,
    title: "Contacts and lists",
    body: "Import a CSV of employees and clients, group them into lists, and see each email as a particular person will get it.",
  },
  {
    icon: CakeSlice,
    title: "Birthdays and anniversaries",
    body: "Greet people on their birthday and work anniversary, remind HR the day before, and tell the whole team.",
  },
  {
    icon: CalendarHeart,
    title: "Holiday calendar",
    body: "Keep your company holidays in one place. Team announcements can wait for the next working day.",
  },
  {
    icon: Share2,
    title: "Social posts",
    body: "Get a LinkedIn or Instagram post drafted for each celebration. Only people who agreed to public posts are named.",
  },
  {
    icon: Bot,
    title: "Works with Claude",
    body: "Connect your account to Claude, then ask what’s coming up, preview the greeting emails and prepare social posts.",
  },
];

const PRIVACY_POINTS = [
  "An unsubscribe link in every campaign, and a do-not-email list that's always respected",
  "A record of why you may email each person",
  "Download or delete everything held about one person",
  "Old records cleaned up automatically, after the time you choose",
];

const STEPS = [
  { title: "Create your account", body: "Choose “Business Owner” when you sign up." },
  { title: "Add your sender and contacts", body: "Connect the address you send from and import your list." },
  { title: "Pick a template and send", body: "Preview it as any contact, then send it to everyone on the list." },
];

/** Marketing page for the Event Mailer. Plans and prices come from lib/mailer/plans.ts, so they always match checkout. */
export default function EmailCampaignsPage() {
  const plans = MAILER_PLANS.filter((plan) => plan.onSale);

  return (
    <SiteShell honoreeName="EveryMoment" navLinks={PLATFORM_NAV_LINKS} showLogin>
      <div className="bg-ivory-50 pb-24 pt-28 sm:pt-32">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs uppercase tracking-[0.3em] text-gold-700">New · Email campaigns for business</p>
            <h1 className="mt-3 font-display text-3xl text-navy-950 sm:text-5xl">
              Remember every client, colleague and occasion
            </h1>
            <p className="mt-5 text-navy-700">
              Send festival greetings, event invitations and company news from one place. Birthday and work anniversary
              emails go out by themselves.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href="/signup?role=business_owner">Start free</Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href={BUSINESS_HOME_PATH}>Open my campaigns</Link>
              </Button>
            </div>
            <p className="mt-3 text-sm text-navy-700">Choose “Business Owner” when you sign up.</p>
          </div>

          <section id="video" className="mx-auto mt-12 max-w-4xl scroll-mt-24" aria-labelledby="video-heading">
            <h2 id="video-heading" className="text-center font-display text-2xl text-navy-950 sm:text-3xl">
              See it in under three minutes
            </h2>
            <WalkthroughVideo
              name="email-campaigns"
              label="Video tour of Email Campaigns: contacts, writing an invitation, automatic birthday emails and privacy tools"
              width={1280}
              height={720}
              captions
              className="mt-6"
            />
            <p className="mt-3 text-center text-sm text-navy-700">Shown with demo data.</p>
          </section>

          <section className="mt-16" aria-labelledby="features-heading">
            <h2 id="features-heading" className="text-center font-display text-2xl text-navy-950 sm:text-3xl">
              What you can do
            </h2>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <div key={title} className="rounded-2xl border border-navy-950/10 bg-white p-6 shadow-sm">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gold-500/15 text-gold-700">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 font-display text-xl text-navy-950">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-navy-700">{body}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-16 grid items-center gap-8 lg:grid-cols-[1fr_1.4fr]" aria-labelledby="automatic-heading">
            <div>
              <h2 id="automatic-heading" className="font-display text-2xl text-navy-950 sm:text-3xl">
                Switch it on once
              </h2>
              <p className="mt-4 text-navy-700">
                Add birthdays and joining dates to your contacts, choose which emails to send and edit the wording. The
                right people are greeted on the right day.
              </p>
            </div>
            <Image
              src="/email-campaigns/automations.webp"
              alt="Switches for the birthday greeting, HR reminder, work anniversary and team announcement emails"
              width={1400}
              height={588}
              className="h-auto w-full rounded-2xl border border-navy-950/10 shadow-lg"
            />
          </section>

          <section
            className="mt-16 grid gap-8 rounded-3xl bg-navy-950 p-8 text-ivory-50 sm:p-12 lg:grid-cols-2"
            aria-labelledby="privacy-heading"
          >
            <div>
              <ShieldCheck className="text-gold-300" size={28} aria-hidden="true" />
              <h2 id="privacy-heading" className="mt-3 font-display text-2xl sm:text-3xl">
                Careful with people&rsquo;s details
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-ivory-100/80">
                Designed with GDPR and India&rsquo;s DPDP Act in mind.
              </p>
            </div>
            <ul className="grid gap-3 text-sm text-ivory-100/85">
              {PRIVACY_POINTS.map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <Check size={16} className="mt-0.5 shrink-0 text-gold-300" aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
          </section>

          <section id="plans" className="mt-16 scroll-mt-24" aria-labelledby="plans-heading">
            <div className="text-center">
              <h2 id="plans-heading" className="font-display text-2xl text-navy-950 sm:text-3xl">
                Simple monthly plans
              </h2>
              <p className="mt-3 text-sm text-navy-700">Pay for a month at a time. Plans don&rsquo;t renew by themselves.</p>
            </div>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {plans.map((plan) => (
                <div key={plan.id} className="flex flex-col rounded-2xl border border-navy-950/10 bg-white p-6 shadow-sm">
                  <h3 className="font-display text-xl text-navy-950">{plan.label}</h3>
                  <p className="mt-2 font-display text-3xl text-navy-950">
                    ₹{plan.priceInr.toLocaleString("en-IN")}
                    <span className="font-sans text-sm text-navy-700"> / month</span>
                  </p>
                  <ul className="mt-4 grid gap-2 text-sm text-navy-700">
                    <li>Up to {plan.maxContacts.toLocaleString("en-IN")} contacts</li>
                    <li>{plan.emailsPerMonth.toLocaleString("en-IN")} emails a month</li>
                    <li>{plan.aiPerMonth.toLocaleString("en-IN")} AI requests a month</li>
                    <li>{plan.resend === "own" ? "Your own Resend account (paid to Resend)" : "EveryMoment sending included"}</li>
                  </ul>
                  {/* Same as "Choose …" under Plan & usage: opens that plan's checkout (after sign-up when needed). */}
                  <div className="mt-auto pt-6">
                    <MailerPlanButton planId={plan.id} label={plan.label} paid={plan.priceInr > 0} />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-center text-xs text-navy-700">An AI request is one email, post or greeting written with AI, or one new AI holiday search.</p>
          </section>

          <section className="mt-16 rounded-3xl border border-gold-500/20 bg-white p-8 sm:p-10" aria-labelledby="start-heading">
            <h2 id="start-heading" className="font-display text-2xl text-navy-950">
              Three steps to your first campaign
            </h2>
            <ol className="mt-6 grid gap-6 sm:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="border-t-2 border-gold-500 pt-4">
                  <span className="font-display text-2xl text-gold-700">{i + 1}</span>
                  <p className="mt-1 font-medium text-navy-950">{step.title}</p>
                  <p className="mt-1 text-sm text-navy-700">{step.body}</p>
                </li>
              ))}
            </ol>
            <Button asChild size="lg" className="mt-8">
              <Link href="/signup?role=business_owner">Start free</Link>
            </Button>
          </section>
        </div>
      </div>
    </SiteShell>
  );
}
