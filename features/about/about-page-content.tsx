import Link from "next/link";

import { BrandButton, BrandCard, BrandHero, BrandSection } from "@/components/brand/brand-page";

const BELIEFS = [
  {
    title: "One link for the whole event",
    body: "The invitation, RSVP, schedule, venue and map all live on one page, so nobody has to dig through a group chat for the address.",
  },
  {
    title: "Guests shouldn't need an account",
    body: "Guests open their link and RSVP or add a photo. No app to install, no password to remember.",
  },
  {
    title: "The host stays in control",
    body: "Every photo, video and message a guest uploads waits for the host's approval before it appears on the page.",
  },
] as const;

const STAGES = [
  {
    step: "Before",
    title: "Invite and RSVP",
    body: "Share a personal link with each guest. They see the invitation, the plan for the day and where to go, and reply in a tap.",
  },
  {
    step: "On the day",
    title: "Schedule and moments",
    body: "Guests check what's happening when, and capture photos, videos and voice notes straight from their phones.",
  },
  {
    step: "After",
    title: "Memories in one place",
    body: "Everyone's photos and wishes end up on one memory wall, instead of scattered across a dozen phones.",
  },
] as const;

const OCCASIONS = ["Birthdays", "Weddings", "Reunions", "Workshops and corporate events", "Life stories"] as const;

/** Body of /aboutus: what EveryMoment is and why it exists, in the brand colours. */
export function AboutPageContent() {
  return (
    <>
      <BrandHero
        eyebrow="About us"
        title="Every celebration deserves"
        highlight="one place to live"
        intro="EveryMoment turns an invitation into a small website for your event: the invite, the RSVPs, the plan for the day, and every photo your guests take, all on one link."
      >
        <BrandButton href="/start">Create your event</BrandButton>
        <BrandButton href="/samples" variant="outline" className="text-white">
          See sample pages
        </BrandButton>
      </BrandHero>

      <BrandSection
        tone="light"
        eyebrow="Why we built it"
        title="Invites got lost in the chat"
        intro="Most invitations still arrive as an image or a PDF in a group chat. Then come the questions: what time, which venue, is there parking? After the event, the best photos stay on guests' phones and never reach the host. We built EveryMoment so one page can handle all of it."
      >
        <div className="grid gap-6 sm:grid-cols-3">
          {BELIEFS.map((item) => (
            <BrandCard key={item.title}>
              <h3 className="font-display text-xl text-brand-ink">{item.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-brand-ink/70">{item.body}</p>
            </BrandCard>
          ))}
        </div>
      </BrandSection>

      <BrandSection
        tone="cream"
        eyebrow="How it works"
        title="Before, during and after"
        intro="One page that changes with your event."
      >
        <div className="grid gap-6 sm:grid-cols-3">
          {STAGES.map((stage) => (
            <BrandCard key={stage.step}>
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-brand-indigo">{stage.step}</p>
              <h3 className="mt-3 font-display text-xl text-brand-ink">{stage.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-brand-ink/70">{stage.body}</p>
            </BrandCard>
          ))}
        </div>
      </BrandSection>

      <BrandSection
        tone="light"
        eyebrow="Who it's for"
        title="Families, couples and teams"
        intro="Whether it's a first birthday or a company offsite, the page works the same way. Pick a template, add your details, and share the link."
      >
        <ul className="flex flex-wrap justify-center gap-3">
          {OCCASIONS.map((occasion) => (
            <li
              key={occasion}
              className="rounded-full border border-brand-indigo/20 bg-brand-cream px-5 py-2 text-sm font-medium text-brand-ink"
            >
              {occasion}
            </li>
          ))}
        </ul>
        <p className="mx-auto mt-10 max-w-2xl text-center text-sm leading-relaxed text-brand-ink/70">
          EveryMoment is made by Krushna Web Works. Questions, ideas or feedback?{" "}
          <Link href="/contact" className="font-medium text-brand-indigo underline underline-offset-4">
            Get in touch
          </Link>
          .
        </p>
      </BrandSection>

      <BrandSection
        tone="dark"
        title="Ready to make yours?"
        intro="It's free to try, and you don't need an account until you're happy with how it looks."
      >
        <div className="flex flex-wrap justify-center gap-3">
          <BrandButton href="/start">Create your event</BrandButton>
          <BrandButton href="/pricing" variant="outline" className="text-white">
            See pricing
          </BrandButton>
        </div>
      </BrandSection>
    </>
  );
}
