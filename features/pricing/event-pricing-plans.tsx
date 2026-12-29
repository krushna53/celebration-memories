"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";

import { ADD_ONS, EVENT_PLAN_CARDS, ORGANISER_PLANS } from "@/features/pricing/plan-data";
import { MailerPlanButton } from "@/features/platform/mailer-plan-button";
import { MAILER_PLANS } from "@/lib/mailer/plans";
import { cn } from "@/lib/utils";

const ORGANISER_WHATSAPP_URL =
  "https://wa.me/919987982969?text=" + encodeURIComponent("Hi, I organise events and would like to know more about the Organiser plans.");

const PRICING_TABS = [
  { id: "events", label: "Events" },
  { id: "organisers", label: "Event organisers" },
  { id: "email-campaigns", label: "Email Campaigns" },
] as const;
type PricingTab = (typeof PRICING_TABS)[number]["id"];

function tabFromHash(hash: string): PricingTab | null {
  const id = hash.replace(/^#/, "");
  return PRICING_TABS.find((t) => t.id === id)?.id ?? null;
}

/** Desktop (md and up) shows one section at a time under tabs; phones keep every section stacked. */
export function EventPricingPlans() {
  const [tab, setTab] = useState<PricingTab>("events");
  // /pricing#organisers and /pricing#email-campaigns open that tab.
  useEffect(() => {
    const sync = () => {
      const fromHash = tabFromHash(window.location.hash);
      if (fromHash) setTab(fromHash);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const hiddenOnDesktop = (id: PricingTab) => (tab === id ? "" : "md:hidden");

  return <>
    <div role="tablist" aria-label="Pricing" className="mx-auto mb-8 hidden w-fit gap-1 rounded-full border border-navy-950/10 bg-white p-1 md:flex">
      {PRICING_TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
        onClick={() => { setTab(t.id); window.history.replaceState(null, "", t.id === "events" ? window.location.pathname : `#${t.id}`); }}
        className={cn("rounded-full px-5 py-2 text-sm font-semibold transition", tab === t.id ? "bg-navy-950 text-white" : "text-navy-700 hover:text-navy-950")}>{t.label}</button>)}
    </div>

    <section id="events" className={hiddenOnDesktop("events")} aria-label="Event plans">
    <p className="text-center text-navy-700">Pay once for one event. Paid plans include 12 months. No auto-renewal.</p>
    <div className="mt-7 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
      {EVENT_PLAN_CARDS.map((plan, index) => <article key={plan.name} className={cn("flex flex-col rounded-2xl border bg-white p-6", index === 1 ? "border-gold-500 shadow-md" : "border-navy-950/10")}>
        <h2 className="font-display text-2xl text-navy-950">{plan.name}</h2>
        <p className="mt-4 font-display text-4xl text-navy-950">{plan.price}<span className="ml-2 font-sans text-sm text-navy-700">{index ? "/ event" : "forever"}</span></p>
        <p className="mt-2 text-sm text-navy-700">USD: {plan.usd}{index ? " / event · enquire" : ""}</p>
        <ul className="my-6 space-y-3 text-sm text-navy-700">
          {[index ? "1 event · 12 months" : "1 free event per account", plan.guests, `${plan.storage} storage`, plan.team, ...("extras" in plan ? plan.extras : [])].map(feature => <li key={feature} className="flex gap-2"><Check size={17} aria-hidden="true" className="shrink-0 text-gold-600"/>{feature}</li>)}
        </ul>
        <Link href={plan.plan ? `/account/billing?plan=${plan.plan}` : "/start"} className={cn("mt-auto rounded-full px-4 py-3 text-center text-sm font-semibold", index === 1 ? "bg-gold-500 text-navy-950" : "bg-navy-950 text-white")}>{plan.plan ? `Choose ${plan.name}` : "Start free"}</Link>
      </article>)}
    </div>
    <p className="mt-6 text-center text-sm text-navy-700">Every plan includes an event page, RSVP, schedule and photo memories.</p>
    <p className="mt-2 text-center text-xs text-navy-700">Checkout charges INR. <Link href="/contact" className="underline">Contact us for USD pricing.</Link> AI video and reels cost extra.</p>

    <details className="mt-8 rounded-xl border border-navy-950/10 bg-white p-5 text-sm text-navy-700">
      <summary className="cursor-pointer font-semibold text-navy-950">Host regularly? View monthly plans</summary>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <p><strong>Celebration — ₹499 / $7 monthly</strong><br/>2 new events / month · Up to 5 active events</p>
        <p><strong>Studio — ₹1,499 / $19 monthly</strong><br/>10 new events / month · Up to 25 active events</p>
      </div>
      <p className="mt-4">Monthly plans are available by enquiry. Access lasts while subscribed; unused event allowances do not roll over.</p>
      <Link href="/contact" className="mt-3 inline-block font-semibold underline">Enquire about monthly plans</Link>
    </details>
    <details className="mt-3 rounded-xl border border-navy-950/10 bg-white p-5 text-sm text-navy-700">
      <summary className="cursor-pointer font-semibold text-navy-950">What counts as one event?</summary>
      <p className="mt-3">One occasion, even over several days. After payment, choose your event in My account to start its 12 months of access.</p>
    </details>
    </section>

    <section id="organisers" className={cn("mt-14 md:mt-0", hiddenOnDesktop("organisers"))} aria-labelledby="organiser-plans-heading">
      <div className="text-center">
        <p className="text-xs uppercase tracking-[0.3em] text-gold-600">For event organisers</p>
        <h2 id="organiser-plans-heading" className="mt-2 font-display text-2xl text-navy-950 sm:text-3xl">Run events for others? Use your own brand.</h2>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-navy-700">
          Wedding planners, event agencies and corporate events teams: manage many events from one login, with your logo on
          every event. <Link href="/corporate" className="underline">See how it works for corporate events</Link>.
        </p>
      </div>
      <div className="mt-7 grid gap-5 md:grid-cols-3">
        {ORGANISER_PLANS.map((plan) => <article key={plan.name} className={cn("flex flex-col rounded-2xl p-6", plan.highlight ? "bg-navy-950 text-ivory-50" : "border border-navy-950/10 bg-white text-navy-950")}>
          <h3 className={cn("font-display text-xl", plan.highlight ? "text-gold-300" : "text-navy-950")}>{plan.name}</h3>
          <p className="mt-3 font-display text-2xl">{plan.price}</p>
          <p className={cn("text-xs", plan.highlight ? "text-ivory-100/70" : "text-navy-700")}>{plan.annual}</p>
          <ul className={cn("my-5 space-y-2.5 text-sm", plan.highlight ? "text-ivory-100/85" : "text-navy-700")}>
            {plan.features.map(feature => <li key={feature} className="flex gap-2"><Check size={16} aria-hidden="true" className={cn("mt-0.5 shrink-0", plan.highlight ? "text-gold-300" : "text-gold-600")}/>{feature}</li>)}
          </ul>
          <a href={ORGANISER_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={cn("mt-auto rounded-full px-4 py-3 text-center text-sm font-semibold", plan.highlight ? "bg-gold-500 text-navy-950" : "bg-navy-950 text-white")}>Talk to us</a>
        </article>)}
      </div>
      <p className="mt-4 text-center text-xs text-navy-700">Organiser plans are set up with you directly while self-serve sign-up is being built. Annual billing saves about two months.</p>
    </section>

    <section id="email-campaigns" className={cn("mt-14 scroll-mt-24 md:mt-0", hiddenOnDesktop("email-campaigns"))} aria-labelledby="email-plans-heading">
      <div className="text-center">
        <p className="text-xs uppercase tracking-[0.3em] text-gold-600">For businesses</p>
        <h2 id="email-plans-heading" className="mt-2 font-display text-2xl text-navy-950 sm:text-3xl">Email Campaigns</h2>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-navy-700">Greetings, invitations and automatic birthday emails for your clients and team. A separate plan from your event page.</p>
      </div>
      <div className="mt-7 grid gap-5 md:grid-cols-3">
        {MAILER_PLANS.filter(plan => plan.onSale).map((plan) => <article key={plan.id} className="flex flex-col rounded-2xl border border-navy-950/10 bg-white p-6">
          <h3 className="font-display text-xl text-navy-950">{plan.label}</h3>
          <p className="mt-3 font-display text-2xl text-navy-950">₹{plan.priceInr.toLocaleString("en-IN")}<span className="ml-1 font-sans text-sm text-navy-700">/ month</span></p>
          <ul className="mt-5 space-y-2.5 text-sm text-navy-700">
            {[`Up to ${plan.maxContacts.toLocaleString("en-IN")} contacts`, `${plan.emailsPerMonth.toLocaleString("en-IN")} emails a month`, `${plan.aiPerMonth.toLocaleString("en-IN")} AI requests a month`].map(feature => <li key={feature} className="flex gap-2"><Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-gold-600"/>{feature}</li>)}
          </ul>
          {/* Same as the /email-campaigns cards: opens this plan's checkout in Plan & usage (sign-up first if needed). */}
          <div className="mt-auto pt-6"><MailerPlanButton planId={plan.id} label={plan.label} paid={plan.priceInr > 0} /></div>
        </article>)}
      </div>
      <p className="mt-4 text-center text-xs text-navy-700">An AI request is one email, post or greeting written with AI, or one new AI holiday search. <Link href="/email-campaigns" className="underline">See Email Campaigns</Link>.</p>
    </section>

    <section className="mt-10 rounded-2xl border border-navy-950/10 bg-white p-6" aria-labelledby="add-ons-heading">
      <h2 id="add-ons-heading" className="font-display text-xl text-navy-950">Add-ons</h2>
      <p className="mt-1 text-sm text-navy-700">For the extras that cost us per use. Add them to any plan.</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {ADD_ONS.map((addOn) => <div key={addOn.name} className="flex items-baseline justify-between gap-4 border-b border-navy-950/5 pb-2 text-sm">
          <dt className="text-navy-950">{addOn.name}</dt>
          <dd className="shrink-0 text-navy-700">{addOn.price}</dd>
        </div>)}
      </dl>
      <a href={ORGANISER_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-sm font-semibold underline">Ask about add-ons</a>
    </section>

  </>;
}
