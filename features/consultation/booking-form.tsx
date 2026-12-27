"use client";

import Link from "next/link";
import Script from "next/script";
import { useEffect, useState } from "react";
import { Check, Loader2, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { bookConsultationAction } from "@/features/consultation/actions";
import { CASHFREE_SDK, useCashfree } from "@/features/consultation/use-cashfree";
import {
  callTimeLabel, CONSULTATION_PLANS, CONSULTATION_TIMEZONE, consultationPrice, slotLabel,
  type ConsultationPlanId, type SlotDay,
} from "@/lib/consultations";
import { cn } from "@/lib/utils";

const PENDING_KEY = "em_consultation_pending";
const field = "w-full rounded-lg bg-white px-3 py-2.5 text-base text-navy-950 ring-1 ring-navy-950/35 focus:outline-none focus:ring-2 focus:ring-gold-600";
const planIds = Object.keys(CONSULTATION_PLANS) as ConsultationPlanId[];

function dayParts(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(day);
  return { weekday: part({ weekday: "short" }), day: part({ day: "numeric" }), month: part({ month: "short" }), full: part({ weekday: "long", day: "numeric", month: "long" }) };
}

/** Choose a call, a time and pay. `slots` holds the free times for each plan's length. */
export function BookingForm({ initialPlan, slots }: { initialPlan: ConsultationPlanId; slots: Record<ConsultationPlanId, SlotDay[]> }) {
  const [planId, setPlanId] = useState(initialPlan);
  const [date, setDate] = useState(slots[initialPlan][0]?.date ?? "");
  const [startsAt, setStartsAt] = useState("");
  const [localTime, setLocalTime] = useState<string | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const { busy, error, setError, pay } = useCashfree();

  const plan = CONSULTATION_PLANS[planId];
  const days = slots[planId];
  const day = days.find((d) => d.date === date) ?? days[0];

  // Families abroad book too: show the call in their own time as well.
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!startsAt || new Date(startsAt).toLocaleString("en", { timeZone: zone }) === new Date(startsAt).toLocaleString("en", { timeZone: CONSULTATION_TIMEZONE })) {
      setLocalTime(null);
      return;
    }
    setLocalTime(new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZoneName: "short" }).format(new Date(startsAt)));
  }, [startsAt]);

  function choosePlan(id: ConsultationPlanId) {
    setPlanId(id);
    // A longer call may not fit where the shorter one did.
    if (!slots[id].some((d) => d.slots.includes(startsAt))) setStartsAt("");
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!startsAt) return setError("Please choose a time for your call.");
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    let previousToken: string | undefined;
    try { previousToken = sessionStorage.getItem(PENDING_KEY) ?? undefined; } catch { /* storage is blocked */ }
    void pay(
      () => bookConsultationAction({ plan: planId, startsAt, name: text("name"), email: text("email"), phone: text("phone"), topic: text("topic"), previousToken }),
      (token) => { try { sessionStorage.setItem(PENDING_KEY, token); } catch { /* storage is blocked */ } },
    );
  }

  return (
    <form onSubmit={submit} className="space-y-12">
      <Script src={CASHFREE_SDK} onReady={() => setScriptReady(true)} onError={() => setError("The payment page couldn't load. Please refresh and try again.")} />

      <fieldset>
        <legend className="font-display text-2xl text-navy-950">1. Choose your call</legend>
        <div className="mt-5 grid gap-5 md:grid-cols-3">
          {planIds.map((id) => {
            const option = CONSULTATION_PLANS[id];
            return (
              <label key={id} className={cn("relative flex cursor-pointer flex-col rounded-2xl bg-white p-6 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-navy-950", planId === id ? "shadow-md ring-2 ring-gold-600" : "ring-1 ring-navy-950/10")}>
                <input type="radio" name="plan" value={id} checked={planId === id} onChange={() => choosePlan(id)} className="sr-only" />
                <span className="flex items-start justify-between gap-3">
                  <span className="font-display text-xl text-navy-950">{option.name}</span>
                  <span aria-hidden="true" className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full", planId === id ? "bg-gold-600 text-white" : "ring-1 ring-navy-950/35")}>
                    {planId === id ? <Check size={14} /> : null}
                  </span>
                </span>
                <span className="mt-3 font-display text-3xl text-navy-950">
                  {consultationPrice(id)}
                  <span className="ml-2 font-sans text-sm text-navy-700">{option.minutes} minutes</span>
                </span>
                {option.badge ? <span className="mt-2 self-start rounded-full bg-gold-500/15 px-2.5 py-1 text-xs font-medium text-navy-950">{option.badge}</span> : null}
                <span className="mt-3 text-sm leading-relaxed text-navy-700">{option.summary}</span>
                <span className="mt-4 grid gap-2 text-sm text-navy-700">
                  {option.includes.map((line) => (
                    <span key={line} className="flex gap-2"><Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-gold-600" />{line}</span>
                  ))}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-display text-2xl text-navy-950">2. Pick a time</legend>
        <p className="mt-1 text-sm text-navy-700">All times are India time.</p>
        {day ? (
          <>
            <div className="mt-4 flex gap-2 overflow-x-auto pb-2" role="group" aria-label="Day">
              {days.map((d) => {
                const parts = dayParts(d.date);
                const chosen = d.date === day.date;
                return (
                  <button key={d.date} type="button" aria-pressed={chosen} aria-label={parts.full} onClick={() => { setDate(d.date); setStartsAt(""); }}
                    className={cn("flex min-w-16 flex-col items-center rounded-xl px-3 py-2", chosen ? "bg-navy-950 text-ivory-50" : "bg-white text-navy-950 ring-1 ring-inset ring-navy-950/20 hover:ring-navy-950/50")}>
                    <span className="text-xs">{parts.weekday}</span>
                    <span className="font-display text-xl leading-tight">{parts.day}</span>
                    <span className="text-xs">{parts.month}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={`Times on ${dayParts(day.date).full}`}>
              {day.slots.map((slot) => (
                <button key={slot} type="button" aria-pressed={slot === startsAt} onClick={() => { setStartsAt(slot); setError(null); }}
                  className={cn("min-h-11 rounded-full px-4 text-sm text-navy-950", slot === startsAt ? "bg-gold-500 font-semibold" : "bg-white ring-1 ring-inset ring-navy-950/20 hover:ring-navy-950/50")}>
                  {slotLabel(slot)}
                </button>
              ))}
            </div>
            <p className="mt-4 min-h-6 text-sm text-navy-950" aria-live="polite">
              {startsAt ? <>Your call: <strong>{callTimeLabel(startsAt)}</strong>{localTime ? ` (${localTime} where you are)` : ""}</> : null}
            </p>
          </>
        ) : (
          <p className="mt-4 rounded-xl border border-navy-950/10 bg-white p-4 text-navy-700">
            No times are free in the next two weeks. <Link href="/contact" className="underline underline-offset-2">Send us a message</Link> and we&rsquo;ll find one.
          </p>
        )}
      </fieldset>

      <fieldset disabled={!day} className="max-w-2xl">
        <legend className="font-display text-2xl text-navy-950">3. Your details</legend>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm text-navy-950">Name
            <input name="name" required minLength={2} maxLength={100} autoComplete="name" className={field} />
          </label>
          <label className="grid gap-1.5 text-sm text-navy-950">Mobile number
            <input name="phone" type="tel" required maxLength={25} autoComplete="tel" className={field} />
          </label>
          <label className="grid gap-1.5 text-sm text-navy-950 sm:col-span-2">Email, for your Google Meet link
            <input name="email" type="email" required maxLength={200} autoComplete="email" className={field} />
          </label>
          <label className="grid gap-1.5 text-sm text-navy-950 sm:col-span-2">What would you like help with? (optional)
            <textarea name="topic" rows={3} maxLength={1000} className={field} />
          </label>
        </div>
        {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
        <Button type="submit" size="lg" disabled={busy || !scriptReady || !day} className="mt-6">
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
          {busy ? "Opening payment…" : `Pay ${consultationPrice(planId)} and book`}
        </Button>
        <p className="mt-3 flex items-start gap-2 text-sm text-navy-700">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            You pay once for this {plan.minutes}-minute call, on Cashfree&rsquo;s secure page. See our{" "}
            <Link href="/refund-policy" className="underline underline-offset-2">refund policy</Link>.
          </span>
        </p>
      </fieldset>
    </form>
  );
}
