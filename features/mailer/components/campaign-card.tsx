"use client";

import { useEffect, useRef, useState } from "react";
import { AlarmClock, Eye, Mail, MoreVertical, Pencil, Trash2 } from "lucide-react";

import type { MailerCampaign } from "@/types/mailer";
import { campaignStats, formatPercent } from "@/lib/mailer/stats";
import { useMailer } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { KindTag, SimulatedBadge, timeAgo } from "@/features/mailer/components/ui";
import { cn } from "@/lib/utils";

/**
 * A campaign row in the Dashboard / Campaigns lists: name with recipient and
 * time chips, a status pill, four numbers split by thin dividers, and a ⋮ menu.
 * A draft shows "—" for the numbers until it's sent.
 */
export function CampaignCard({ campaign, recipientCount }: { campaign: MailerCampaign; recipientCount: number }) {
  const navigate = useMailerNav();
  const sent = campaign.status === "sent";
  const stats = campaignStats(campaign.recipients);
  const open = () => navigate(sent ? { name: "campaign", id: campaign.id } : { name: "editor", id: campaign.id });
  const dash = "—";

  const metrics: { label: string; value: string }[] = [
    { label: "Delivered", value: sent ? stats.delivered.toLocaleString("en-IN") : dash },
    { label: "Clicked", value: sent ? stats.clicked.toLocaleString("en-IN") : dash },
    { label: "Delivery Rate", value: sent ? formatPercent(stats.deliveryRate) : dash },
    { label: "Click Rate", value: sent ? formatPercent(stats.clickRate) : dash },
  ];

  return (
    <div className="rounded-2xl border border-navy-950/[0.07] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(30,27,75,0.04)]">
      <div className="grid items-center gap-4 lg:grid-cols-[minmax(0,1.3fr)_auto_minmax(0,2fr)_auto]">
        {/* Name + chips */}
        <div className="min-w-0">
          <button type="button" onClick={open} className="block max-w-full truncate text-left font-semibold text-navy-950 hover:text-gold-600">
            {campaign.name}
          </button>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-navy-700">
            <span className="inline-flex overflow-hidden rounded-md border border-navy-950/15">
              <span className="flex items-center gap-1.5 px-2 py-1" title={sent ? "Emails sent" : "Would go to"}>
                <Mail size={14} aria-hidden="true" />
                {(sent ? stats.sent : recipientCount).toLocaleString("en-IN")}
              </span>
              <span
                className="flex items-center gap-1.5 border-l border-navy-950/15 px-2 py-1"
                title={sent && campaign.sentAt ? "Sent" : "Last edited"}
              >
                <AlarmClock size={14} aria-hidden="true" />
                {timeAgo(sent && campaign.sentAt ? campaign.sentAt : campaign.updatedAt)}
              </span>
            </span>
            <KindTag kind={campaign.kind} />
            {sent && campaign.simulated ? <SimulatedBadge /> : null}
          </div>
        </div>

        {/* Status */}
        <div>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
              sent ? "bg-emerald-50 text-emerald-700" : "bg-navy-950/[0.06] text-navy-700/80",
            )}
          >
            <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", sent ? "bg-emerald-500" : "bg-navy-700/50")} />
            {sent ? "Sent" : "Draft"}
          </span>
        </div>

        {/* Numbers */}
        <dl className="grid grid-cols-2 gap-y-3 sm:grid-cols-4 sm:divide-x sm:divide-navy-950/10">
          {metrics.map((m) => (
            <div key={m.label} className="px-3 first:pl-0 sm:px-4">
              <dd className="text-lg font-semibold tabular-nums text-navy-950">{m.value}</dd>
              <dt className="text-xs text-navy-700/65">{m.label}</dt>
            </div>
          ))}
        </dl>

        <CardMenu campaign={campaign} sent={sent} onOpen={open} />
      </div>
    </div>
  );
}

function CardMenu({ campaign, sent, onOpen }: { campaign: MailerCampaign; sent: boolean; onOpen: () => void }) {
  const { run } = useMailer();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  async function remove() {
    setOpen(false);
    if (!confirm(`Delete "${campaign.name}"${sent ? " and its results" : ""}?`)) return;
    const result = await run((repo) => repo.deleteCampaign(campaign.id));
    if (!result.ok) setError(result.error);
  }

  const item = "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-navy-950/5";
  return (
    <div ref={ref} className="relative justify-self-end">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`More actions for ${campaign.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-navy-950/10 text-navy-700 hover:bg-navy-950/5"
      >
        <MoreVertical size={16} />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-xl border border-navy-950/10 bg-white py-1 shadow-lg">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpen();
            }}
            className={cn(item, "text-navy-950")}
          >
            {sent ? <Eye size={15} /> : <Pencil size={15} />}
            {sent ? "View results" : "Edit"}
          </button>
          <button type="button" role="menuitem" onClick={remove} className={cn(item, "text-red-600")}>
            <Trash2 size={15} />
            Delete
          </button>
        </div>
      ) : null}
      {error ? <p className="absolute right-0 mt-1 w-56 text-right text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
