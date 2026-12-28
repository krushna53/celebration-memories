"use client";

import { useMemo, useRef, useState } from "react";
import { Cake, Camera, Loader2, PartyPopper, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { todayIn, upcomingOccasions, type UpcomingOccasion } from "@/lib/mailer/automations";
import { useMailer } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { Card, ErrorText } from "@/features/mailer/components/ui";
import { ContactAvatar, photoToSquarePng } from "@/features/mailer/components/contact-photo";
import { CONTACT_PHOTO_ACCEPT_ATTR } from "@/lib/mailer/contact-photo";
import type { MailerContact } from "@/types/mailer";

/** How far ahead the dashboard looks, and how many cards each row shows. */
const DAYS_AHEAD = 30;
const PER_ROW = 4;

/**
 * Dashboard "Upcoming Celebrations": the next 30 days of birthdays and work
 * anniversaries from the contacts' dates (same rule the automations use —
 * lib/mailer/automations.ts upcomingOccasions). Each card shows the
 * contact's photo (initials until one is added — the camera button on the
 * card uploads one). A card opens Publish, where the day's wishes are sent
 * and posted.
 */
export function UpcomingCelebrations() {
  const { data } = useMailer();
  const navigate = useMailerNav();
  const today = todayIn(Date.now());
  const upcoming = useMemo(() => upcomingOccasions(data.contacts, today, DAYS_AHEAD), [data.contacts, today]);
  const birthdays = upcoming.filter((o) => o.kind === "birthday");
  const anniversaries = upcoming.filter((o) => o.kind === "work_anniversary");

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl text-navy-950">Upcoming Celebrations</h2>
        <button
          type="button"
          onClick={() => navigate({ name: "automations" })}
          className="text-sm font-medium text-gold-600 hover:text-gold-500"
        >
          Next {DAYS_AHEAD} days · Automations
        </button>
      </div>

      {upcoming.length === 0 ? (
        <p className="rounded-xl bg-ivory-50 px-4 py-6 text-center text-sm text-navy-700/80">
          No birthdays or work anniversaries in the next {DAYS_AHEAD} days. Add dates of birth and joining dates in{" "}
          <button type="button" onClick={() => navigate({ name: "contacts" })} className="font-medium text-gold-600 underline underline-offset-2">
            Contacts
          </button>
          .
        </p>
      ) : (
        <div className="space-y-4">
          <Row items={birthdays} today={today} kind="birthday" onOpen={() => navigate({ name: "publish" })} />
          <Row items={anniversaries} today={today} kind="work_anniversary" onOpen={() => navigate({ name: "publish" })} />
        </div>
      )}
    </Card>
  );
}

const KIND_STYLE: Record<UpcomingOccasion["kind"], { label: string; icon: LucideIcon; card: string; avatar: string; bar: string; text: string; muted: string; today: string }> = {
  birthday: {
    label: "Birthday",
    icon: Cake,
    card: "border-gold-200 bg-gold-100/50",
    avatar: "bg-gold-500 text-white",
    bar: "bg-gold-500",
    text: "text-navy-950",
    muted: "text-navy-700",
    today: "text-gold-600",
  },
  work_anniversary: {
    label: "Anniversary",
    icon: PartyPopper,
    card: "border-navy-600/15 bg-navy-600/5",
    avatar: "bg-navy-600 text-white",
    bar: "bg-navy-600",
    text: "text-navy-950",
    muted: "text-navy-700",
    today: "text-gold-600",
  },
};

function Row({
  items,
  today,
  kind,
  onOpen,
}: {
  items: UpcomingOccasion[];
  today: string;
  kind: UpcomingOccasion["kind"];
  onOpen: () => void;
}) {
  if (items.length === 0) return null;
  const style = KIND_STYLE[kind];
  const Icon = style.icon;
  const shown = items.slice(0, PER_ROW);
  const more = items.length - shown.length;

  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {shown.map((o) => {
          const name = `${o.contact.firstName} ${o.contact.lastName}`.trim() || o.contact.email;
          return (
            <li key={`${o.kind}:${o.contact.id}`} className="relative">
              <button
                type="button"
                onClick={onOpen}
                title={`Send wishes to ${name}`}
                className={cn(
                  "flex w-full flex-col items-center gap-2 rounded-2xl border px-3 py-4 text-center transition hover:shadow-md",
                  style.card,
                )}
              >
                <span className={cn("flex items-center gap-1.5 text-sm font-medium", style.text)}>
                  <Icon size={16} aria-hidden="true" />
                  {style.label}
                  {o.kind === "work_anniversary" ? <span className={style.muted}>· {o.years}y</span> : null}
                </span>
                <ContactAvatar
                  photoUrl={o.contact.photoUrl}
                  firstName={o.contact.firstName}
                  lastName={o.contact.lastName}
                  email={o.contact.email}
                  className="h-16 w-16 text-xl"
                  fallbackClassName={style.avatar}
                />
                <span className={cn("w-full truncate text-sm font-medium", style.text)}>{name}</span>
                <span className={cn("h-1.5 w-3/4 rounded-full", style.bar)} aria-hidden="true" />
                <span className={cn("text-sm", o.date === today ? cn("font-semibold", style.today) : style.muted)}>
                  {o.date === today ? "Today" : formatDayMonthYear(o.date)}
                </span>
              </button>
              <PhotoButton contact={o.contact} name={name} />
            </li>
          );
        })}
      </ul>
      {more > 0 ? (
        <p className="mt-2 text-right text-xs text-navy-700/70">
          +{more} more {kind === "birthday" ? "birthdays" : "anniversaries"}
        </p>
      ) : null}
    </div>
  );
}

/** The camera button on a card: pick a photo → crop → upload → save it on the contact. */
function PhotoButton({ contact, name }: { contact: MailerContact; name: string }) {
  const { run } = useMailer();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    let png: Blob;
    try {
      png = await photoToSquarePng(file);
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "That photo couldn't be used.");
      return;
    }
    const result = await run(async (repo) => {
      const photoUrl = await repo.uploadContactPhoto(png);
      return repo.saveContact(
        {
          firstName: contact.firstName,
          lastName: contact.lastName,
          email: contact.email,
          company: contact.company,
          phone: contact.phone,
          eventIds: contact.eventIds,
          roles: contact.roles,
          dateOfBirth: contact.dateOfBirth ?? "",
          joiningDate: contact.joiningDate ?? "",
          department: contact.department ?? "",
          subscribed: contact.subscribed,
          photoUrl,
        },
        contact.id,
      );
    });
    setBusy(false);
    if (!result.ok) setError(result.error);
  }

  const label = contact.photoUrl ? `Change ${name}'s photo` : `Upload a photo of ${name}`;
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        title={label}
        aria-label={label}
        className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full border border-navy-950/10 bg-white/90 text-navy-700 shadow-sm transition hover:text-gold-600 disabled:opacity-60"
      >
        {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Camera size={15} aria-hidden="true" />}
      </button>
      <input
        ref={input}
        type="file"
        accept={CONTACT_PHOTO_ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error ? (
        <div className="mt-2">
          <ErrorText>{error}</ErrorText>
        </div>
      ) : null}
    </>
  );
}

/** YYYY-MM-DD → DD-MM-YYYY, no timezone shift (it's a calendar date). */
export function formatDayMonthYear(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : date;
}
