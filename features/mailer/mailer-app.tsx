"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { BarChart3, Briefcase, Cake, Contact, SlidersHorizontal, Gauge, CalendarDays, FlaskConical, Instagram, Linkedin, Send, Share2, LayoutDashboard, LayoutTemplate, ListChecks, Loader2, Mail, Palette, Plus, RotateCcw, Settings, ShieldCheck, Users } from "lucide-react";

import type { MailerMode } from "@/lib/mailer/mode";
import { cn } from "@/lib/utils";
import { MailerProvider, useMailerStatus } from "@/features/mailer/mailer-provider";
import type { MailerCall } from "@/features/mailer/repository";
import { MailerNavContext, type MailerView } from "@/features/mailer/mailer-nav";
import { peekPendingPlan } from "@/lib/mailer/pending-plan";
import { CampaignsView, DashboardView, NewCampaignTiles } from "@/features/mailer/components/campaigns-view";
import { CampaignEditor } from "@/features/mailer/components/campaign-editor";
import { CampaignDetail } from "@/features/mailer/components/campaign-detail";
import { AnalyticsView } from "@/features/mailer/components/analytics-view";
import { ContactsView } from "@/features/mailer/components/contacts-view";
import { ListsView } from "@/features/mailer/components/lists-view";
import { TemplatesView } from "@/features/mailer/components/templates-view";
import { AutomationsView } from "@/features/mailer/components/automations-view";
import { BrandSettingsView } from "@/features/mailer/components/brand-settings-view";
import { HolidayCalendarView } from "@/features/mailer/components/holiday-calendar-view";
import { SocialView } from "@/features/mailer/components/social-view";
import { InstagramSettingsView } from "@/features/mailer/components/instagram-settings-view";
import { LinkedInSettingsView } from "@/features/mailer/components/linkedin-settings-view";
import { PlanView } from "@/features/mailer/components/plan-view";
import { PrivacyView } from "@/features/mailer/components/privacy-view";
import { PublishView } from "@/features/mailer/components/publish-view";
import { ErrorText, Modal, primaryButton, secondaryButton } from "@/features/mailer/components/ui";
import { HrProvider } from "@/features/hr/components/hr-provider";
import { HrDashboardView } from "@/features/hr/components/hr-dashboard-view";
import { EmployeesView } from "@/features/hr/components/employees-view";
import { HrSettingsView } from "@/features/hr/components/hr-settings-view";

type Section = "dashboard" | "campaigns" | "analytics" | "contacts" | "lists" | "templates" | "automations" | "brand" | "holidays" | "social" | "publish" | "instagram" | "linkedin" | "plan" | "privacy" | "hr" | "hr-employees" | "hr-settings";

/** HR Management (docs/hr-onboarding-plan.md) — employees in Supabase, same company as the Mailer. */
const HR_SECTIONS: { id: Section; label: string; icon: LucideIcon; title: string; subtitle: string }[] = [
  { id: "hr", label: "HR Dashboard", icon: Briefcase, title: "HR Dashboard", subtitle: "Your team at a glance — who's joining, who's onboarding." },
  { id: "hr-employees", label: "Employees", icon: Contact, title: "Employees", subtitle: "Everyone in your company, their managers, buddies and joining dates." },
  { id: "hr-settings", label: "HR Settings", icon: SlidersHorizontal, title: "HR Settings", subtitle: "Timezone, HR and IT contacts, and copying employees to your contacts." },
];
const isHrSection = (s: Section) => s === "hr" || s === "hr-employees" || s === "hr-settings";

const SECTIONS: { id: Section; label: string; icon: LucideIcon; title: string; subtitle: string }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, title: "Dashboard", subtitle: "Here's how your email campaigns are doing." },
  { id: "campaigns", label: "Campaigns", icon: Mail, title: "Campaigns", subtitle: "Greetings, invitations and announcements." },
  { id: "analytics", label: "Analytics", icon: BarChart3, title: "Analytics", subtitle: "Delivery and click statistics across campaigns." },
  { id: "contacts", label: "Contacts", icon: Users, title: "Contacts", subtitle: "Everyone you can email, linked to your events." },
  { id: "lists", label: "Lists", icon: ListChecks, title: "Lists", subtitle: "Groups of contacts to send to together." },
  { id: "templates", label: "Templates", icon: LayoutTemplate, title: "Templates", subtitle: "Reusable designs for each kind of email." },
  { id: "automations", label: "Automations", icon: Cake, title: "Automations", subtitle: "Birthday greetings, HR reminders and work anniversaries — sent automatically." },
];

/** Shown in the settings group at the bottom of the sidebar, just above Email Settings. */
const BRAND_SECTION = {
  id: "brand" as const,
  label: "Brand Settings",
  icon: Palette,
  title: "Brand Settings",
  subtitle: "Your logo and colors, used in every email you send.",
};

/** Company Holiday Calendar — saved in Supabase for the signed-in company (both mock and live mode). */
const HOLIDAYS_SECTION = {
  id: "holidays" as const,
  label: "Holiday Calendar",
  icon: CalendarDays,
  title: "Company Holiday Calendar",
  subtitle: "Pick your company's holidays for the year, and add your own.",
};

/** The company's plan, contacts and monthly emails (live mode — mock mode has no plan). */
const PLAN_SECTION = {
  id: "plan" as const,
  label: "Plan & usage",
  icon: Gauge,
  title: "Plan & usage",
  subtitle: "Your plan, and how much of it you've used this month.",
};

/** People's data requests, the do-not-email list and permission records. */
const PRIVACY_SECTION = {
  id: "privacy" as const,
  label: "Data & privacy",
  icon: ShieldCheck,
  title: "Data & privacy",
  subtitle: "Export or delete one person's data, and see who must not be emailed.",
};

/** LinkedIn / Instagram posts for birthdays and work anniversaries (live mode). */
const SOCIAL_SECTION = {
  id: "social" as const,
  label: "Social posts",
  icon: Share2,
  title: "Social posts",
  subtitle: "Celebrate colleagues on LinkedIn and Instagram — review each post before it goes out.",
};

/** One celebration to LinkedIn, Instagram and Email on a single page, with "Rewrite with AI" (live mode). */
const PUBLISH_SECTION = {
  id: "publish" as const,
  label: "Publish",
  icon: Send,
  title: "Share a celebration",
  subtitle: "Pick where it goes, adjust each version, then publish.",
};

/** The Meta app details and connection for Instagram posting (live mode). */
const INSTAGRAM_SECTION = {
  id: "instagram" as const,
  label: "Instagram Settings",
  icon: Instagram,
  title: "Instagram Settings",
  subtitle: "Connect your Instagram account for birthday and work-anniversary posts.",
};

/** The LinkedIn app details and connection for LinkedIn posting (live mode). */
const LINKEDIN_SECTION = {
  id: "linkedin" as const,
  label: "LinkedIn Settings",
  icon: Linkedin,
  title: "LinkedIn Settings",
  subtitle: "Connect your LinkedIn profile for birthday and work-anniversary posts.",
};

const ALL_SECTIONS = [...HR_SECTIONS, ...SECTIONS, BRAND_SECTION, HOLIDAYS_SECTION, SOCIAL_SECTION, PUBLISH_SECTION, INSTAGRAM_SECTION, LINKEDIN_SECTION, PLAN_SECTION, PRIVACY_SECTION];

const EMAIL_SETTINGS_HREF = "/admin/mailer/email-settings";

/** Entry point for /admin/mailer — everything below runs in the browser. */
export function MailerApp({
  mode,
  call,
  emailSettingsHref = EMAIL_SETTINGS_HREF,
}: {
  mode: MailerMode;
  /** Live mode: the Server Action every Mailer read/write goes through. */
  call?: MailerCall;
  emailSettingsHref?: string;
}) {
  return (
    <MailerProvider mode={mode} call={call}>
      <MailerShell emailSettingsHref={emailSettingsHref} />
    </MailerProvider>
  );
}

function sectionOf(view: MailerView): Section {
  if (view.name === "campaign" || view.name === "editor") return "campaigns";
  return view.name;
}

function MailerShell({ emailSettingsHref }: { emailSettingsHref: string }) {
  const { mode, data, loadError, run } = useMailerStatus();
  const [view, setView] = useState<MailerView>({ name: "dashboard" });
  // Links like /admin/mailer?view=social (e.g. back from connecting LinkedIn) open that screen.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v === "social") setView({ name: "social" });
    else if (v === "publish") setView({ name: "publish" });
    else if (v === "instagram") setView({ name: "instagram" });
    else if (v === "linkedin") setView({ name: "linkedin" });
    else if (v === "plan" && mode === "live") setView({ name: "plan" });
    else if (v === "hr" || v === "hr-employees" || v === "hr-settings") setView({ name: v } as MailerView);
    // A plan picked on /email-campaigns (lib/mailer/pending-plan.ts): Plan & usage opens its checkout.
    else if (mode === "live" && peekPendingPlan()) setView({ name: "plan" });
  }, [mode]);
  const [picking, setPicking] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const navigate = (next: MailerView) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (mode === "supabase") {
    return (
      <div className="rounded-2xl border border-navy-950/10 bg-white p-6">
        <h1 className="font-display text-2xl text-navy-950">Event Mailer</h1>
        <p className="mt-2 max-w-xl text-sm text-navy-700/75">
          The Mailer&rsquo;s database isn&rsquo;t set up yet, so it only runs in mock mode for now. Add{" "}
          <code className="rounded bg-navy-950/5 px-1 py-0.5">NEXT_PUBLIC_MAILER_MODE=mock</code> to <code className="rounded bg-navy-950/5 px-1 py-0.5">.env.local</code>{" "}
          and restart the dev server to try it with demo data. Nothing is sent in mock mode.
        </p>
        <Link href={emailSettingsHref} className={cn(secondaryButton, "mt-4")}>
          <Settings size={15} /> Email Settings
        </Link>
      </div>
    );
  }

  if (loadError) return <ErrorText>{loadError}</ErrorText>;
  if (!data) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-navy-700/60">
        <Loader2 size={16} className="animate-spin" /> Loading the Mailer...
      </div>
    );
  }

  const active = sectionOf(view);
  const section = ALL_SECTIONS.find((s) => s.id === active)!;

  async function resetDemo() {
    if (!confirm("Reset the Mailer to the demo data? Your contacts, lists, templates and campaigns in this browser will be replaced.")) return;
    const result = await run((repo) => repo.resetDemoData());
    if (result.ok) {
      setResetError(null);
      setView({ name: "dashboard" });
    } else setResetError(result.error);
  }

  return (
    <MailerNavContext.Provider value={navigate}>
      {/*
        Wider than the admin layout's max-w-6xl on big screens (the editors and
        previews need the room): centred, up to 90rem, 1.5rem from each edge.
        Margins, not a transform — a transform would break the fixed modals inside.
      */}
      <div className="rounded-3xl border border-navy-950/[0.07] bg-[#fafafb] p-2 sm:p-3 lg:relative lg:left-1/2 lg:ml-[calc(min(calc(100vw-3rem),90rem)/-2)] lg:w-[min(calc(100vw-3rem),90rem)]">
        <div className="flex flex-col gap-3 md:flex-row md:gap-4">
          {/* Sidebar (a scrolling tab row on phones) */}
          <aside className="md:w-52 md:shrink-0">
            <div className="rounded-2xl bg-white p-3 md:sticky md:top-4">
              <div className="flex items-center gap-2 px-1 pb-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gold-500 text-white">
                  <Mail size={16} />
                </span>
                <span className="font-display text-lg text-navy-950">Event Mailer</span>
              </div>
              <nav aria-label="Mailer" className="-mx-1 flex gap-1 overflow-x-auto pb-1 md:mx-0 md:flex-col md:overflow-visible md:pb-0">
                <p className="hidden px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-navy-700/45 md:block">HR Management</p>
                {HR_SECTIONS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => navigate({ name: s.id } as MailerView)}
                    aria-current={active === s.id ? "page" : undefined}
                    className={cn(
                      "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                      active === s.id ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                    )}
                  >
                    <s.icon size={16} aria-hidden="true" />
                    {s.label}
                  </button>
                ))}
                <p className="hidden px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-navy-700/45 md:block">Email Campaigns</p>
                {SECTIONS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => navigate({ name: s.id } as MailerView)}
                    aria-current={active === s.id ? "page" : undefined}
                    className={cn(
                      "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                      active === s.id ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                    )}
                  >
                    <s.icon size={16} aria-hidden="true" />
                    {s.label}
                  </button>
                ))}
                {/* Settings group: Brand Settings (Mailer data, so mock mode keeps it in this browser) … */}
                <div className="flex shrink-0 md:mt-2 md:border-t md:border-navy-950/[0.06] md:pt-2">
                  <button
                    type="button"
                    onClick={() => navigate({ name: "brand" })}
                    aria-current={active === "brand" ? "page" : undefined}
                    className={cn(
                      "flex w-full shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                      active === "brand" ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                    )}
                  >
                    <BRAND_SECTION.icon size={16} aria-hidden="true" />
                    {BRAND_SECTION.label}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => navigate({ name: "holidays" })}
                  aria-current={active === "holidays" ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                    active === "holidays" ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                  )}
                >
                  <HOLIDAYS_SECTION.icon size={16} aria-hidden="true" />
                  {HOLIDAYS_SECTION.label}
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ name: "social" })}
                  aria-current={active === "social" ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                    active === "social" ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                  )}
                >
                  <SOCIAL_SECTION.icon size={16} aria-hidden="true" />
                  {SOCIAL_SECTION.label}
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ name: "publish" })}
                  aria-current={active === "publish" ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                    active === "publish" ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                  )}
                >
                  <PUBLISH_SECTION.icon size={16} aria-hidden="true" />
                  {PUBLISH_SECTION.label}
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ name: "instagram" })}
                  aria-current={active === "instagram" ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                    active === "instagram" ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                  )}
                >
                  <INSTAGRAM_SECTION.icon size={16} aria-hidden="true" />
                  {INSTAGRAM_SECTION.label}
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ name: "linkedin" })}
                  aria-current={active === "linkedin" ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                    active === "linkedin" ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                  )}
                >
                  <LINKEDIN_SECTION.icon size={16} aria-hidden="true" />
                  {LINKEDIN_SECTION.label}
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ name: "privacy" })}
                  aria-current={active === "privacy" ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                    active === "privacy" ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                  )}
                >
                  <PRIVACY_SECTION.icon size={16} aria-hidden="true" />
                  {PRIVACY_SECTION.label}
                </button>
                {mode === "live" ? (
                  <button
                    type="button"
                    onClick={() => navigate({ name: "plan" })}
                    aria-current={active === "plan" ? "page" : undefined}
                    className={cn(
                      "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                      active === "plan" ? "bg-navy-950/[0.06] font-medium text-navy-950" : "text-navy-700/70 hover:bg-navy-950/[0.03] hover:text-navy-950",
                    )}
                  >
                    <PLAN_SECTION.icon size={16} aria-hidden="true" />
                    {PLAN_SECTION.label}
                  </button>
                ) : null}
                {/* … and the real (server-side) Email Settings — a separate page, not part of the mock data. */}
                <Link
                  href={emailSettingsHref}
                  className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-navy-700/70 transition hover:bg-navy-950/[0.03] hover:text-navy-950"
                >
                  <Settings size={16} aria-hidden="true" />
                  Email Settings
                </Link>
              </nav>
              {mode === "mock" ? (
                <div className="mt-4 hidden rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 md:block">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <FlaskConical size={13} /> Mock mode
                  </p>
                  <p className="mt-1">Saved in this browser only. No real email is sent.</p>
                  <button type="button" onClick={resetDemo} className="mt-2 inline-flex items-center gap-1 font-medium underline underline-offset-2">
                    <RotateCcw size={12} /> Reset demo data
                  </button>
                </div>
              ) : (
                <div className="mt-4 hidden rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 md:block">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Mail size={13} /> Live mode
                  </p>
                  <p className="mt-1">Saved on the server. Campaigns send real email through your verified Email Settings.</p>
                </div>
              )}
            </div>
          </aside>

          {/* Main */}
          <main className="min-w-0 flex-1 rounded-2xl bg-white p-4 sm:p-6">
            {mode === "mock" ? (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 md:hidden">
                <FlaskConical size={14} className="mt-0.5 shrink-0" />
                <p className="flex-1">Mock mode — saved in this browser only, no real email is sent.</p>
                <button type="button" onClick={resetDemo} className="shrink-0 font-medium underline">
                  Reset
                </button>
              </div>
            ) : (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 md:hidden">
                <Mail size={14} className="mt-0.5 shrink-0" />
                <p className="flex-1">Live mode — campaigns send real email.</p>
              </div>
            )}
            <ErrorText>{resetError}</ErrorText>

            {view.name !== "editor" && view.name !== "campaign" ? (
              <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="font-display text-2xl text-navy-950 sm:text-3xl">{section.title}</h1>
                  <p className="mt-1 text-sm text-navy-700/60">{section.subtitle}</p>
                </div>
                {!isHrSection(active) && view.name !== "brand" && view.name !== "holidays" && view.name !== "social" && view.name !== "publish" && view.name !== "instagram" && view.name !== "linkedin" && view.name !== "plan" && view.name !== "privacy" ? (
                  <button type="button" onClick={() => setPicking(true)} className={primaryButton}>
                    <Plus size={16} /> New Campaign
                  </button>
                ) : null}
              </div>
            ) : null}

            {isHrSection(active) ? (
              <HrProvider>
                {view.name === "hr" ? <HrDashboardView /> : null}
                {view.name === "hr-employees" ? <EmployeesView /> : null}
                {view.name === "hr-settings" ? <HrSettingsView /> : null}
              </HrProvider>
            ) : null}
            {view.name === "dashboard" ? <DashboardView /> : null}
            {view.name === "campaigns" ? <CampaignsView /> : null}
            {view.name === "analytics" ? <AnalyticsView /> : null}
            {view.name === "contacts" ? <ContactsView /> : null}
            {view.name === "lists" ? <ListsView /> : null}
            {view.name === "templates" ? <TemplatesView /> : null}
            {view.name === "automations" ? <AutomationsView /> : null}
            {view.name === "brand" ? <BrandSettingsView /> : null}
            {view.name === "holidays" ? <HolidayCalendarView /> : null}
            {view.name === "social" ? <SocialView /> : null}
            {view.name === "publish" ? <PublishView /> : null}
            {view.name === "instagram" ? <InstagramSettingsView /> : null}
            {view.name === "linkedin" ? <LinkedInSettingsView /> : null}
            {view.name === "plan" ? <PlanView /> : null}
            {view.name === "privacy" ? <PrivacyView /> : null}
            {view.name === "campaign" ? <CampaignDetail key={view.id} id={view.id} /> : null}
            {view.name === "editor" ? <CampaignEditor key={view.id ?? `new-${view.kind}`} id={view.id} kind={view.kind} /> : null}
          </main>
        </div>
      </div>

      {picking ? (
        <Modal title="What kind of campaign?" onClose={() => setPicking(false)} wide>
          <NewCampaignTiles onPick={() => setPicking(false)} />
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={() => setPicking(false)} className={secondaryButton}>
              Cancel
            </button>
          </div>
        </Modal>
      ) : null}
    </MailerNavContext.Provider>
  );
}
