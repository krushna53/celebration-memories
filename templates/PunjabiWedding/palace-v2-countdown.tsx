"use client";

import { CalendarDays, Clock, Heart, Hourglass, type LucideIcon } from "lucide-react";

import { useCountdown } from "@/hooks/use-countdown";
import styles from "./palace-v2.module.css";

const UNITS: readonly (readonly ["days" | "hours" | "minutes" | "seconds", string, LucideIcon])[] = [
  ["days", "Days", CalendarDays],
  ["hours", "Hours", Clock],
  ["minutes", "Minutes", Hourglass],
  ["seconds", "Seconds", Heart],
];

/** Royal Punjabi Palace v2: four separate cards, one per unit, each with its own icon. */
export function PalaceCountdown({ date, title }: { date: string; title: string }) {
  const time = useCountdown(date);
  if (time?.isPast) return null;
  return (
    <section id="countdown" className={styles.countdown} aria-label={title}>
      <dl>
        {UNITS.map(([unit, label, Icon]) => (
          <div key={unit} className={styles.unit}>
            <Icon className={styles.unitIcon} size={22} strokeWidth={2.2} aria-hidden="true" fill={unit === "seconds" ? "currentColor" : "none"} />
            <dt>{label}</dt>
            <dd>{time ? String(time[unit]).padStart(2, "0") : "–"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
