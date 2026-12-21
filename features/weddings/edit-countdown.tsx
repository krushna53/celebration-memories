"use client";

import { useEffect, useState } from "react";
import { formatEventDate, formatEventTime } from "@/lib/timezone";

function remaining(ms: number) {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), mins = minutes % 60;
  return [days && `${days}d`, (days || hours) && `${hours}h`, `${mins}m`].filter(Boolean).join(" ");
}

/** "You can edit until …" with a live countdown; tells the page to refresh the moment editing freezes. */
export function EditCountdown({ until, timezone }: { until: string; timezone: string }) {
  const end = Date.parse(until);
  const [now, setNow] = useState(() => Date.now());
  const open = end > now;
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    // Reload when editing freezes so the page swaps to its locked state (and an open editor stops saving).
    const freeze = setTimeout(() => window.location.reload(), Math.min(end - Date.now() + 1000, 2_147_000_000));
    return () => { clearInterval(timer); clearTimeout(freeze); };
  }, [open, end]);

  const deadline = `${formatEventDate(until, timezone)}, ${formatEventTime(until, timezone)}`;
  return open
    ? <p role="status" className="rounded-lg bg-[#fdf1d8] px-3 py-2 text-sm text-stone-800">
      Changes allowed until <strong>{deadline}</strong> · <span className="font-semibold tabular-nums text-[#70252b]">{remaining(end - now)} left</span>
    </p>
    : <p role="status" className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-700">Editing closed on {deadline}. Changes are frozen.</p>;
}
