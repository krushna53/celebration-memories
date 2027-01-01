import { formatCalendarDate, formatEventTime } from "@/lib/timezone";

/** Sign-in times for the platform-wide account lists, in IST (there's no per-event zone for those pages). */

export const DAY_MS = 24 * 60 * 60 * 1000;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "3 hours ago". */
export function timeAgo(iso: string, now: number): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), "hour");
  if (abs < 30 * 86400) return relative.format(Math.round(seconds / 86400), "day");
  if (abs < 365 * 86400) return relative.format(Math.round(seconds / (30 * 86400)), "month");
  return relative.format(Math.round(seconds / (365 * 86400)), "year");
}

/** "Oct 7, 2026". */
export function istDay(iso: string): string {
  const yyyyMmDd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso));
  return formatCalendarDate(yyyyMmDd);
}

/** "Oct 7, 2026 · 9:42 AM". */
export function istDayTime(iso: string): string {
  return `${istDay(iso)} · ${formatEventTime(iso)}`;
}

/** How many of these accounts signed in during the last `days` days. */
export function signedInWithin(rows: readonly { lastSignInAt: string | null }[], days: number, now: number): number {
  return rows.filter((row) => row.lastSignInAt && now - new Date(row.lastSignInAt).getTime() < days * DAY_MS).length;
}
