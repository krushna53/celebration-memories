"use client";

import { useCountdown } from "@/hooks/use-countdown";
import { COUNTDOWN_UNITS, countdownKey, type CountdownLabels } from "./countdown";
import { Ornament } from "./phulkari-v2-ornaments";
import styles from "./phulkari-v2.module.css";

/** Punjabi Phulkari v2: the countdown on a magenta band, a gold flourish either side. */
export function PhulkariCountdown({ date, title, labels }: { date: string; title: string; labels: CountdownLabels }) {
  const time = useCountdown(date);
  if (time?.isPast) return null;
  return (
    <section id="countdown" className={styles.countdown} aria-label={title}>
      <h2 data-reveal data-edit="countdownTitle">{title}</h2>
      <div className={styles.countRow}>
        <Ornament className={styles.countOrnament} />
        <dl data-reveal data-reveal-style="zoom">
          {COUNTDOWN_UNITS.map((unit) => (
            <div key={unit}>
              <dt data-edit={countdownKey[unit]} data-edit-at="below">{labels[unit]}</dt>
              <dd data-edit={unit === "days" ? "startAt" : undefined} data-edit-at="left">{time ? String(time[unit]).padStart(2, "0") : "–"}</dd>
            </div>
          ))}
        </dl>
        <Ornament className={`${styles.countOrnament} ${styles.mirror}`} />
      </div>
    </section>
  );
}
