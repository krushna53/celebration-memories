"use client";

import { CheckCircle2, MailX, Megaphone, MousePointerClick, Send } from "lucide-react";

import { AUTOMATION_KINDS, type AutomationLogEntry } from "@/types/mailer";
import { formatMailerDate } from "@/lib/mailer/tokens";

import { campaignStats, formatPercent, sumStats } from "@/lib/mailer/stats";
import { useMailer } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { Card, EmptyState, KindTag, SimulatedBadge, StatCard } from "@/features/mailer/components/ui";

function RateBar({ value, color }: { value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-20 overflow-hidden rounded-full bg-navy-950/[0.06]">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <span className="w-11 text-right tabular-nums">{formatPercent(value)}</span>
    </div>
  );
}

/** Totals across every sent campaign, then a per-campaign comparison. */
export function AnalyticsView() {
  const { data } = useMailer();
  const navigate = useMailerNav();
  const sent = data.campaigns
    .filter((c) => c.status === "sent")
    .sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""));
  const rows = sent.map((c) => ({ campaign: c, stats: campaignStats(c.recipients) }));
  const totals = sumStats(rows.map((r) => r.stats));
  // Team announcements (Automations): one summary row per type and day.
  const announcements = (data.automationLog ?? []).filter((e) => e.sentCount !== undefined);

  if (sent.length === 0 && announcements.length === 0) {
    return <EmptyState title="No sent campaigns yet">Send (or simulate) a campaign to see delivery and click statistics here.</EmptyState>;
  }

  return (
    <div className="space-y-6">
      {sent.length > 0 ? (
      <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Send} label="Emails Sent" value={totals.sent.toLocaleString("en-IN")} note={`${sent.length} campaign${sent.length === 1 ? "" : "s"}`} />
        <StatCard icon={CheckCircle2} label="Delivered" value={totals.delivered.toLocaleString("en-IN")} note={formatPercent(totals.deliveryRate)} tone="good" />
        <StatCard icon={MousePointerClick} label="Clicks" value={totals.clicked.toLocaleString("en-IN")} note={formatPercent(totals.clickRate)} tone="good" />
        <StatCard
          icon={MailX}
          label="Bounced + Failed"
          value={(totals.bounced + totals.failed).toLocaleString("en-IN")}
          note={totals.recipients ? formatPercent((totals.bounced + totals.failed) / totals.recipients) : undefined}
          tone={totals.bounced + totals.failed ? "bad" : "neutral"}
        />
      </div>

      <Card>
        <h2 className="mb-4 font-display text-xl text-navy-950">Campaign performance</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-navy-700/60">
              <tr className="border-b border-navy-950/10">
                <th className="py-2 pr-3 font-medium">Campaign</th>
                <th className="py-2 pr-3 text-right font-medium">Sent</th>
                <th className="py-2 pr-3 text-right font-medium">Delivered</th>
                <th className="py-2 pr-3 text-right font-medium">Bounced</th>
                <th className="py-2 pr-3 text-right font-medium">Failed</th>
                <th className="py-2 pr-3 text-right font-medium">Clicks</th>
                <th className="py-2 pr-3 font-medium">Delivery rate</th>
                <th className="py-2 font-medium">Click rate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ campaign, stats }) => (
                <tr key={campaign.id} className="border-b border-navy-950/5 last:border-0">
                  <td className="py-3 pr-3">
                    <button type="button" onClick={() => navigate({ name: "campaign", id: campaign.id })} className="text-left font-medium text-navy-950 hover:text-gold-600">
                      {campaign.name}
                    </button>
                    <div className="mt-1 flex items-center gap-1.5">
                      <KindTag kind={campaign.kind} />
                      {campaign.simulated ? <SimulatedBadge /> : null}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-right tabular-nums">{stats.sent}</td>
                  <td className="py-3 pr-3 text-right tabular-nums">{stats.delivered}</td>
                  <td className="py-3 pr-3 text-right tabular-nums">{stats.bounced}</td>
                  <td className="py-3 pr-3 text-right tabular-nums">{stats.failed}</td>
                  <td className="py-3 pr-3 text-right tabular-nums">{stats.clicked}</td>
                  <td className="py-3 pr-3">
                    <RateBar value={stats.deliveryRate} color="bg-emerald-500" />
                  </td>
                  <td className="py-3">
                    <RateBar value={stats.clickRate} color="bg-violet-500" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-navy-700/55">
          Delivery rate = delivered ÷ accepted by the provider. Click rate = clicked ÷ delivered.
        </p>
      </Card>
      </>
      ) : null}

      {announcements.length > 0 ? <AnnouncementStats entries={announcements} /> : null}
    </div>
  );
}

const KIND_LABEL = Object.fromEntries(AUTOMATION_KINDS.map((k) => [k.kind, k.label]));

/** Team announcements, a separate email type: sent / failed per type and day. */
function AnnouncementStats({ entries }: { entries: AutomationLogEntry[] }) {
  const sentTotal = entries.reduce((n, e) => n + (e.sentCount ?? 0), 0);
  const failedTotal = entries.reduce((n, e) => n + (e.failedCount ?? 0), 0);
  const simulated = entries.some((e) => e.status === "simulated");
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl text-navy-950">
          <Megaphone size={18} className="text-navy-700/60" /> Team announcements
        </h2>
        {simulated ? <SimulatedBadge /> : null}
        <span className="ml-auto text-sm text-navy-700/70">
          <strong className="text-navy-950">{sentTotal.toLocaleString("en-IN")}</strong> sent ·{" "}
          <strong className={failedTotal ? "text-red-700" : "text-navy-950"}>{failedTotal.toLocaleString("en-IN")}</strong> failed
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="text-xs text-navy-700/60">
            <tr className="border-b border-navy-950/10">
              <th className="py-2 pr-3 font-medium">Day</th>
              <th className="py-2 pr-3 font-medium">Type</th>
              <th className="py-2 pr-3 font-medium">Celebrating</th>
              <th className="py-2 pr-3 text-right font-medium">Sent</th>
              <th className="py-2 text-right font-medium">Failed</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.key} className="border-b border-navy-950/5 last:border-0">
                <td className="py-2.5 pr-3 whitespace-nowrap">{formatMailerDate(e.occasionDate)}</td>
                <td className="py-2.5 pr-3">{KIND_LABEL[e.kind] ?? e.kind}</td>
                <td className="py-2.5 pr-3">{e.contactName}</td>
                <td className="py-2.5 pr-3 text-right tabular-nums">{e.sentCount ?? 0}</td>
                <td className={`py-2.5 text-right tabular-nums ${e.failedCount ? "text-red-700" : ""}`}>{e.failedCount ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
