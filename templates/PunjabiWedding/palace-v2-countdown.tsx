"use client";

import { CalendarDays, Clock, Heart, Hourglass, type LucideIcon } from "lucide-react";

import { useCountdown } from "@/hooks/use-countdown";
import { countdownKey, type CountdownLabels } from "./countdown";
import styles from "./palace-v2.module.css";

const UNITS: readonly (readonly [keyof CountdownLabels, LucideIcon])[] = [
  ["days", CalendarDays],
  ["hours", Clock],
  ["minutes", Hourglass],
  ["seconds", Heart],
];

/** Royal Punjabi Palace v2: four separate cards, one per unit, each with its own icon. */
export function PalaceCountdown({ date, title, labels }: { date: string; title: string; labels: CountdownLabels }) {
  const time = useCountdown(date);
  if (time?.isPast) return null;
  return (
    <section id="countdown" className={styles.countdown} aria-label={title}>
      <dl>
        {UNITS.map(([unit, Icon]) => (
          <div key={unit} className={styles.unit}>
            <Icon className={styles.unitIcon} size={22} strokeWidth={2.2} aria-hidden="true" fill={unit === "seconds" ? "currentColor" : "none"} />
            <dt data-edit={countdownKey[unit]} data-edit-at="below">{labels[unit]}</dt>
            <dd data-edit={unit === "days" ? "startAt" : undefined}>{time ? String(time[unit]).padStart(2, "0") : "–"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
