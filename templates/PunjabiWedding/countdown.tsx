"use client";

import { useCountdown } from "@/hooks/use-countdown";
import styles from "./wedding.module.css";

/** Where each unit's word is kept (lib/wedding-parts.ts). */
export const countdownKey = { days: "wDays", hours: "wHours", minutes: "wMinutes", seconds: "wSeconds" } as const;

export const COUNTDOWN_UNITS = ["days", "hours", "minutes", "seconds"] as const;
export type CountdownLabels = Record<(typeof COUNTDOWN_UNITS)[number], string>;

export function WeddingCountdown({ date, title, labels }: { date: string; title: string; labels: CountdownLabels }) {
  const time = useCountdown(date);
  if (time?.isPast) return null;
  return (
    <section id="countdown" className={styles.countdown} aria-label={title}>
      <h2 data-edit="countdownTitle">{title}</h2>
      <dl>
        {COUNTDOWN_UNITS.map((unit) => (
          <div key={unit}><dt data-edit={countdownKey[unit]} data-edit-at="below">{labels[unit]}</dt><dd data-edit={unit === "days" ? "startAt" : undefined} data-edit-at="left">{time ? String(time[unit]).padStart(2, "0") : "–"}</dd></div>
        ))}
      </dl>
    </section>
  );
}
