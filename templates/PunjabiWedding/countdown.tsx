"use client";

import { useCountdown } from "@/hooks/use-countdown";
import styles from "./wedding.module.css";

export function WeddingCountdown({ date, title }: { date: string; title: string }) {
  const time = useCountdown(date);
  if (time?.isPast) return null;
  return (
    <section id="countdown" className={styles.countdown} aria-label={title}>
      <h2>{title}</h2>
      <dl>
        {(["days", "hours", "minutes", "seconds"] as const).map((unit) => (
          <div key={unit}><dt>{unit}</dt><dd>{time ? String(time[unit]).padStart(2, "0") : "–"}</dd></div>
        ))}
      </dl>
    </section>
  );
}
