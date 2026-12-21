"use client";

import { useCountdown } from "@/hooks/use-countdown";
import { Ornament } from "./phulkari-v2-ornaments";
import styles from "./phulkari-v2.module.css";

const UNITS = [["days", "Days"], ["hours", "Hours"], ["minutes", "Minutes"], ["seconds", "Seconds"]] as const;

/** Punjabi Phulkari v2: the countdown on a magenta band, a gold flourish either side. */
export function PhulkariCountdown({ date, title }: { date: string; title: string }) {
  const time = useCountdown(date);
  if (time?.isPast) return null;
  return (
    <section id="countdown" className={styles.countdown} aria-label={title}>
      <h2 data-reveal>{title}</h2>
      <div className={styles.countRow}>
        <Ornament className={styles.countOrnament} />
        <dl data-reveal data-reveal-style="zoom">
          {UNITS.map(([unit, label]) => (
            <div key={unit}>
              <dt>{label}</dt>
              <dd>{time ? String(time[unit]).padStart(2, "0") : "–"}</dd>
            </div>
          ))}
        </dl>
        <Ornament className={`${styles.countOrnament} ${styles.mirror}`} />
      </div>
    </section>
  );
}
