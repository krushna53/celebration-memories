import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  ChevronDown,
  Facebook,
  Instagram,
  Linkedin,
  Mail,
  PenLine,
  Send,
  Share2,
  Users,
  type LucideIcon,
} from "lucide-react";

import { SiteShell } from "@/components/layout/site-shell";
import { MAILER_PLANS, MAILER_PLAN_IDS, POPULAR_MAILER_PLAN, TRIAL_DAYS, formatRupees } from "@/lib/mailer/plans";

export const metadata: Metadata = {
  title: "Bulk Emails, Social Stories & Employee Celebrations | EveryMoment",
  description:
    "Send bulk email campaigns, share updates on Instagram, LinkedIn and Facebook, and automate birthday and work-anniversary greetings for your employees — all in one place.",
};

/** Signup with the Business Owner role pre-selected → lands on the Event Mailer. */
const TRIAL_HREF = "/signup?role=business_owner";
const DEMO_HREF =
  "https://wa.me/919987982969?text=" +
  encodeURIComponent("Hi, I'd like a demo of EveryMoment email campaigns.");

const TRUST = ["No setup fee", `${TRIAL_DAYS}-day free trial`, "No auto-debit — renew monthly"];

const FEATURES: { icon: LucideIcon; title: string; body: string; tone: string; iconTone: string }[] = [
  {
    icon: Mail,
    title: "Bulk Email Campaigns",
    body: "Create, schedule and send emails to employees or customers.",
    tone: "bg-gold-100/50 border-gold-200",
    iconTone: "text-gold-600",
  },
  {
    icon: Share2,
    title: "Social Media Stories",
    body: "Share your updates on Instagram, LinkedIn and Facebook.",
    tone: "bg-navy-600/5 border-navy-600/15",
    iconTone: "text-navy-600",
  },
  {
    icon: CalendarDays,
    title: "Employee Celebrations",
    body: "Automate birthday, work anniversary and milestone greetings.",
    tone: "bg-ivory-100 border-ivory-200",
    iconTone: "text-gold-600",
  },
  {
    icon: BarChart3,
    title: "Campaign Analytics",
    body: "Track delivery, opens, clicks and engagement.",
    tone: "bg-navy-950/5 border-navy-950/10",
    iconTone: "text-navy-700",
  },
];

const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Users, title: "Upload Contacts", body: "Import your employee or customer list." },
  { icon: PenLine, title: "Create Campaign", body: "Design your email or social media content." },
  { icon: Send, title: "Publish & Track", body: "Send your campaign and view real-time results." },
];

/** Prices and limits come from lib/mailer/plans.ts — the same numbers the checkout charges and the Mailer enforces. */
const PLANS = MAILER_PLAN_IDS.map((id) => ({
  id,
  name: MAILER_PLANS[id].name,
  price: formatRupees(MAILER_PLANS[id].amountPaise),
  features: [...MAILER_PLANS[id].features],
  popular: id === POPULAR_MAILER_PLAN,
}));

const FAQS: { q: string; a: string }[] = [
  {
    q: "What is EveryMoment Corporate Campaigner?",
    a: "One dashboard for your company's communication: bulk email campaigns, social media posts, and automatic birthday and work-anniversary greetings for your team.",
  },
  {
    q: "Can I send bulk emails to employees and customers?",
    a: "Yes. Import your contacts from a CSV, group them into lists, pick a template and send now or schedule it for later. Every email carries an unsubscribe link.",
  },
  {
    q: "Can I share content on Instagram, LinkedIn and Facebook?",
    a: "Connect your company accounts once in Settings, then share a campaign or a celebration card from the same screen you write the email in.",
  },
  {
    q: "Can I automate birthday and work anniversary emails?",
    a: "Yes. Add birthdays and joining dates to your contacts and EveryMoment sends a personal greeting on the day, plus an optional note to the rest of the team.",
  },
  {
    q: "Is there a free trial?",
    a: `Yes — every new account gets ${TRIAL_DAYS} days free (Starter limits). After that you pay month by month with Cashfree; nothing is auto-debited, so to stop you simply don't renew.`,
  },
];

const btnPrimary =
  "inline-flex items-center justify-center rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:shadow-md hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const btnOutline =
  "inline-flex items-center justify-center rounded-full border border-gold-600 bg-white px-7 py-3 text-sm font-semibold text-gold-600 transition hover:bg-gold-600/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/** Marketing page for the Event Mailer (bulk email + social + employee celebrations). */
export default function EmailCampaignsPage() {
  return (
    <SiteShell honoreeName="EveryMoment" hideNavbar hideChatWidget>
      <div className="overflow-x-clip bg-white font-sans text-navy-950">
        <Header />
        <Hero />
        <Features />
        <HowItWorks />
        <Pricing />
        <Faq />
        <FinalCta />
      </div>
    </SiteShell>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-navy-950/10 bg-ivory-50/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-display text-xl font-bold text-navy-950">
          <img src="/brand/everymoment-logo-icon.svg" alt="" aria-hidden="true" className="h-8 w-8" />
          EveryMoment
        </Link>
        <nav aria-label="Page sections" className="hidden items-center gap-8 text-sm font-medium text-navy-700 md:flex">
          <a href="#features" className="hover:text-gold-600">Features</a>
          <a href="#pricing" className="hover:text-gold-600">Pricing</a>
          <a href="#faqs" className="hover:text-gold-600">FAQs</a>
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link href="/login" className="hidden rounded-full border border-navy-950/20 px-4 py-2 sm:inline-flex text-sm font-semibold text-navy-950 hover:bg-navy-950/5">
            Login
          </Link>
          <Link href={TRIAL_HREF} className="whitespace-nowrap rounded-full bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:brightness-110 sm:px-4">
            Start Free Trial
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-ivory-50 via-white to-gold-100/60">
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-24 h-[520px] w-[720px] rounded-full bg-gold-200/40 blur-3xl" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:py-20">
        <div>
          <p className="inline-block rounded-full bg-gold-100 px-3 py-1.5 text-sm font-medium text-gold-600">
            Corporate Communication Platform
          </p>
          <h1 className="mt-5 font-display text-4xl font-bold leading-[1.15] text-navy-950 sm:text-5xl">
            Bulk Emails, Social Stories and Employee <span className="text-gold-600">Celebrations</span> in One Place.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-navy-700">
            Help your business communicate, engage and celebrate important moments with your employees and customers.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={TRIAL_HREF} className={btnPrimary}>Start Free Trial</Link>
            <a href={DEMO_HREF} target="_blank" rel="noopener noreferrer" className={btnOutline}>Book a Demo</a>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-navy-700">
            {TRUST.map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check size={16} className="text-gold-600" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <LaptopMockup />
      </div>
    </section>
  );
}

/** A drawn (not screenshot) preview of the Create Campaign screen. */
function LaptopMockup() {
  const channels: { icon: LucideIcon; label: string; color: string }[] = [
    { icon: Mail, label: "Email Campaign", color: "text-gold-600" },
    { icon: Instagram, label: "Instagram", color: "text-pink-600" },
    { icon: Linkedin, label: "LinkedIn", color: "text-sky-700" },
    { icon: Facebook, label: "Facebook", color: "text-blue-600" },
  ];
  return (
    <div aria-hidden="true" className="mx-auto w-full max-w-[520px]">
      <div className="rounded-t-2xl bg-navy-950 p-2.5 pb-3.5 shadow-2xl">
        <div className="flex min-h-[230px] overflow-hidden rounded bg-white text-[10px] sm:text-[11px]">
          <div className="w-[28%] border-r border-navy-950/10 bg-ivory-50 p-2.5">
            <div className="mb-3 flex items-center gap-1 font-bold text-navy-950">
              <img src="/brand/everymoment-logo-icon.svg" alt="" className="h-3.5 w-3.5" />
              EveryMoment
            </div>
            {[
              [Send, "Campaigns", true],
              [Users, "Contacts", false],
              [PenLine, "Templates", false],
              [BarChart3, "Analytics", false],
            ].map(([Icon, label, active]) => {
              const I = Icon as LucideIcon;
              return (
                <div
                  key={label as string}
                  className={`mb-1 flex items-center gap-1.5 rounded px-1.5 py-1 ${active ? "bg-gold-100 text-gold-600" : "text-navy-700"}`}
                >
                  <I size={10} />
                  {label as string}
                </div>
              );
            })}
          </div>
          <div className="flex-1 p-3">
            <p className="font-semibold text-navy-950">Create Campaign</p>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {channels.map(({ icon: I, label, color }) => (
                <div key={label} className="flex flex-col items-center gap-1 rounded-md border border-navy-950/10 bg-white px-1 py-2 text-center shadow-sm">
                  <I size={18} className={color} />
                  <span className="leading-tight text-navy-700">{label}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 font-semibold text-navy-950">Recent Campaigns</p>
            <div className="mt-1.5 divide-y divide-navy-950/10 rounded-md border border-navy-950/10">
              {[
                ["Employee Birthday Wishes", "Sent", "bg-emerald-100 text-emerald-700"],
                ["Festival Greetings", "Scheduled", "bg-navy-600/10 text-navy-600"],
              ].map(([name, status, tone]) => (
                <div key={name} className="flex items-center justify-between gap-2 px-2 py-1.5">
                  <span className="flex items-center gap-1 text-navy-700">
                    <Mail size={10} className="text-gold-600" />
                    {name}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 ${tone}`}>{status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="-mx-[5%] h-3 rounded-b-xl bg-gradient-to-b from-navy-700/40 to-navy-700/70" />
    </div>
  );
}

function Features() {
  return (
    <section id="features" className="scroll-mt-20 py-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 className="text-center font-display text-3xl font-bold text-navy-950">Everything you need to communicate better</h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, body, tone, iconTone }) => (
            <div key={title} className={`rounded-2xl border p-6 text-center ${tone}`}>
              <Icon size={40} strokeWidth={1.75} className={`mx-auto ${iconTone}`} aria-hidden="true" />
              <h3 className="mt-4 font-display text-lg font-bold text-navy-950">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-navy-700/80">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="pb-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 className="text-center font-display text-3xl font-bold text-navy-950">How It Works</h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="contents">
              <div className="flex items-center gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gold-500 text-lg font-bold text-white">
                  {i + 1}
                </span>
                <Icon size={40} strokeWidth={1.5} className="shrink-0 text-navy-600" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-lg font-bold text-navy-950">{title}</h3>
                  <p className="text-sm text-navy-700/80">{body}</p>
                </div>
              </div>
              {i < STEPS.length - 1 && (
                <ArrowRight className="hidden text-gold-400 md:block" size={22} aria-hidden="true" />
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-20 bg-ivory-50 py-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 className="text-center font-display text-3xl font-bold text-navy-950">Simple Pricing Plans</h2>
        <p className="mt-2 text-center text-navy-700">Choose a plan that fits your business.</p>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`relative rounded-2xl bg-white p-7 shadow-sm ${plan.popular ? "border-2 border-gold-500 shadow-gold-200 md:-my-2 md:py-9" : "border border-navy-950/10"}`}
            >
              {plan.popular && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gold-500 px-3 py-1 text-xs font-semibold text-white">
                  Most Popular
                </span>
              )}
              <h3 className="font-display text-xl font-bold text-navy-950">{plan.name}</h3>
              <p className="mt-2">
                <span className="text-3xl font-extrabold text-navy-950">{plan.price}</span>{" "}
                <span className="text-navy-700/70">/month</span>
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-navy-800">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check size={16} className="mt-0.5 shrink-0 text-gold-600" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
              <Link href={`/account/profile?plan=${plan.id}#checkout`} className={`mt-7 w-full ${plan.popular ? btnPrimary : btnOutline}`}>
                Get Started
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section id="faqs" className="scroll-mt-20 py-16">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_2fr]">
        <div>
          <h2 className="font-display text-4xl font-bold leading-tight text-navy-950">
            Frequently <span className="block text-gold-600">Asked Questions</span>
          </h2>
          <p className="mt-3 text-lg text-navy-700">Quick answers to common questions.</p>
        </div>
        <div className="space-y-3">
          {FAQS.map(({ q, a }) => (
            <details key={q} className="group rounded-xl border border-navy-950/10 bg-white px-5 py-3 open:border-gold-300">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-navy-950 [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown size={18} className="shrink-0 text-navy-700/60 transition group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-navy-700/80">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="px-4 pb-16 sm:px-6">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-r from-navy-950 via-navy-800 to-navy-700 px-6 py-12 text-center text-white">
        <Send aria-hidden="true" size={64} strokeWidth={1.25} className="absolute bottom-6 right-8 hidden -rotate-12 text-gold-300/80 md:block" />
        <h2 className="font-display text-3xl font-bold text-ivory-50 sm:text-4xl">Make every communication count.</h2>
        <p className="mt-2 text-ivory-100/80">Get started with EveryMoment today.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href={TRIAL_HREF} className="rounded-full bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground hover:brightness-110">
            Start Free Trial
          </Link>
          <a
            href={DEMO_HREF}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-ivory-50/70 px-8 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            Book a Demo
          </a>
        </div>
      </div>
    </section>
  );
}
