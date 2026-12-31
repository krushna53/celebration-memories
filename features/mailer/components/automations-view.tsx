"use client";

import { useEffect, useMemo, useState } from "react";
import { Cake, CalendarClock, Eye, Loader2, Megaphone, Play, RotateCcw, Save, ScrollText, Send, Users } from "lucide-react";

import {
  AUTOMATION_KINDS,
  type AnnouncementOptions,
  type AnnouncementSchedule,
  type AutomationKind,
  type AutomationLogEntry,
  type AutomationPreview,
  type AutomationRunResult,
  type AutomationSettings,
  type MailerSender,
} from "@/types/mailer";
import {
  applyAutomationTokens,
  AUTOMATION_SEND_HOUR,
  AUTOMATION_TOKENS,
  automationSettingsOf,
  defaultAutomationContent,
  sampleAutomationTokens,
  todayIn,
  upcomingOccasions,
} from "@/lib/mailer/automations";
import {
  ANNOUNCEMENT_TOKENS,
  announcementAudience,
  announcementEmailFor,
  announcementOptionsOf,
  defaultAnnouncementOptions,
  defaultAnnouncementSchedule,
  isAnnouncementKind,
  meetingLinkProblem,
  sampleAnnouncementGroup,
  SEND_AT_OPTIONS,
} from "@/lib/mailer/announcements";
import { companyNameOf } from "@/lib/mailer/company";
import { MAILER_TOKENS, formatMailerDate } from "@/lib/mailer/tokens";
import { contactDisplayName } from "@/lib/mailer/email";
import { useMailer } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { companyHolidayDaysAction } from "@/features/mailer/holiday-actions";
import { EmailPreview } from "@/features/mailer/components/email-preview";
import { EmailStyleSwitch } from "@/features/mailer/components/email-style-switch";
import { Card, EmptyState, ErrorText, Field, formatDateTime, inputClasses, primaryButton, secondaryButton } from "@/features/mailer/components/ui";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<AutomationLogEntry["status"], string> = {
  sending: "bg-navy-950/[0.05] text-navy-700",
  sent: "bg-emerald-50 text-emerald-800",
  failed: "bg-red-50 text-red-800",
  simulated: "bg-amber-50 text-amber-800",
};

const KIND_LABEL = Object.fromEntries(AUTOMATION_KINDS.map((k) => [k.kind, k.label])) as Record<AutomationKind, string>;

/** "09:30" → "9:30 AM". */
function timeLabel(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Birthday greetings, HR reminders, work anniversaries and team announcements, sent automatically every day. */
export function AutomationsView() {
  const { data, run, mode } = useMailer();
  const navigate = useMailerNav();
  const saved = useMemo(() => automationSettingsOf(data), [data]);
  const [settings, setSettings] = useState<AutomationSettings>(saved);
  const [open, setOpen] = useState<AutomationKind | null>(null);
  const [busy, setBusy] = useState<"save" | "run" | "preview" | "reset" | null>(null);
  const [testing, setTesting] = useState<AutomationKind | null>(null);
  const [testNote, setTestNote] = useState<{ kind: AutomationKind; ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [senders, setSenders] = useState<MailerSender[] | null>(mode === "live" ? null : []);
  const today = todayIn(Date.now());
  const [runDate, setRunDate] = useState(today);
  const [preview, setPreview] = useState<AutomationPreview | null>(null);
  const [lastRun, setLastRun] = useState<AutomationRunResult | null>(null);
  // Company days off (Holiday Calendar): mock mode passes them along; live mode's server reads them itself.
  const [holidays, setHolidays] = useState<string[]>([]);

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const schedule: AnnouncementSchedule = settings.announcementSchedule ?? defaultAnnouncementSchedule();

  useEffect(() => {
    if (mode !== "live") return;
    let cancelled = false;
    void run((repo) => repo.listSenders()).then((r) => {
      if (!cancelled) setSenders(r.ok ? r.value : []);
    });
    return () => {
      cancelled = true;
    };
    // Load the verified senders once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (mode !== "mock") return;
    let cancelled = false;
    void companyHolidayDaysAction({ year: Number(today.slice(0, 4)) })
      .then((r) => {
        if (!cancelled && r.success) setHolidays(r.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mode, today]);

  // A preview belongs to one day and the saved settings. Compared by value: every
  // repository call reloads the data (a new object), which mustn't clear the preview.
  const savedKey = JSON.stringify(saved);
  useEffect(() => setPreview(null), [runDate, savedKey]);

  const withDob = data.contacts.filter((c) => c.dateOfBirth).length;
  const withJoining = data.contacts.filter((c) => c.joiningDate).length;
  const hrTeam = data.contacts.filter((c) => c.subscribed && c.roles.includes("hr"));
  const upcoming = useMemo(() => upcomingOccasions(data.contacts, today, 30), [data.contacts, today]);
  const log = data.automationLog ?? [];

  const setRule = (kind: AutomationKind, patch: Partial<AutomationSettings["rules"][AutomationKind]>) =>
    setSettings((s) => ({ ...s, rules: { ...s.rules, [kind]: { ...s.rules[kind], ...patch } } }));
  const setContent = (kind: AutomationKind, field: keyof AutomationSettings["rules"][AutomationKind]["content"], value: string) =>
    setSettings((s) => ({ ...s, rules: { ...s.rules, [kind]: { ...s.rules[kind], content: { ...s.rules[kind].content, [field]: value } } } }));
  const setAnnouncement = (kind: AutomationKind, patch: Partial<AnnouncementOptions>) =>
    setSettings((s) => ({
      ...s,
      rules: { ...s.rules, [kind]: { ...s.rules[kind], announcement: { ...defaultAnnouncementOptions(), ...s.rules[kind].announcement, ...patch } } },
    }));
  const setSchedule = (patch: Partial<AnnouncementSchedule>) => setSettings((s) => ({ ...s, announcementSchedule: { ...schedule, ...patch } }));

  async function save() {
    setBusy("save");
    setError(null);
    setNotice(null);
    const result = await run((repo) => repo.saveAutomationSettings(settings));
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setSettings(result.value);
    setNotice("Saved.");
  }

  async function loadPreview() {
    setBusy("preview");
    setError(null);
    setLastRun(null);
    const result = await run((repo) => repo.previewAutomations({ date: runDate, holidays }));
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setPreview(result.value);
  }

  async function runNow() {
    setBusy("run");
    setError(null);
    setNotice(null);
    const result = await run((repo) => repo.runAutomations({ date: runDate, holidays }));
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setLastRun(result.value);
    setPreview(null);
  }

  /** Testing aid: forget what was sent on the chosen day, so Run now sends it again. */
  async function resetDay() {
    if (
      !confirm(
        `Testing only: forget every automatic email already sent for ${formatMailerDate(runDate)}? Run now will then send that day's emails again — to real people in live mode.`,
      )
    )
      return;
    setBusy("reset");
    setError(null);
    setLastRun(null);
    const result = await run((repo) => repo.resetAutomationDay(runDate));
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setPreview(null);
    setNotice(`${formatMailerDate(runDate)} reset — click Preview to see what would go now.`);
  }

  async function sendTest(kind: AutomationKind) {
    setTesting(kind);
    setTestNote(null);
    const result = await run((repo) => repo.sendAutomationTest(kind, settings));
    setTesting(null);
    if (!result.ok) return setTestNote({ kind, ok: false, text: result.error });
    setTestNote({
      kind,
      ok: true,
      text: result.value.sentTo
        ? `Test email sent to ${result.value.sentTo} (with sample names). Check your inbox.`
        : "Mock mode doesn't send real email — the preview beside the editor is what it would look like.",
    });
  }

  const enabledCount = AUTOMATION_KINDS.filter((k) => saved.rules[k.kind].enabled).length;
  const announcementsOn = AUTOMATION_KINDS.some((k) => isAnnouncementKind(k.kind) && settings.rules[k.kind].enabled);
  const previewTotal = preview
    ? preview.personal.reduce((n, p) => n + p.count, 0) + preview.announcements.reduce((n, a) => n + a.recipientCount, 0)
    : 0;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-pink-700">
            <Cake size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-medium text-navy-950">How automations work</h2>
            <p className="mt-1 text-sm text-navy-700/70">
              Every day from {AUTOMATION_SEND_HOUR}:00 India time, the Mailer checks your contacts&rsquo; <strong>date of birth</strong> and{" "}
              <strong>joining date</strong> and sends the emails switched on below. Team announcements go at their own time ({timeLabel(schedule.sendAt)}). Each email goes once — never twice.{" "}
              {mode === "mock" ? <strong>Mock mode: nothing is really sent — use &ldquo;Run now&rdquo; to see what would go.</strong> : null}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-navy-950/[0.05] px-2.5 py-1 text-navy-700">{withDob} with a date of birth</span>
              <span className="rounded-full bg-navy-950/[0.05] px-2.5 py-1 text-navy-700">{withJoining} with a joining date</span>
              <span className={cn("rounded-full px-2.5 py-1", hrTeam.length ? "bg-navy-950/[0.05] text-navy-700" : "bg-amber-50 text-amber-900")}>
                {hrTeam.length} with the HR role
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
                {enabledCount} of {AUTOMATION_KINDS.length} switched on
              </span>
            </div>
          </div>
          <button type="button" onClick={() => navigate({ name: "contacts" })} className={secondaryButton}>
            <Users size={15} /> Edit dates in Contacts
          </button>
        </div>
      </Card>

      <ErrorText>{error}</ErrorText>

      {/* Sender */}
      <Card className="grid gap-4 sm:grid-cols-2">
        <Field label="From name" hint="(shown as {{sender_name}})" htmlFor="au-sender-name">
          <input
            id="au-sender-name"
            className={inputClasses}
            value={settings.senderName}
            maxLength={80}
            placeholder="ABC Technologies HR Team"
            onChange={(e) => setSettings((s) => ({ ...s, senderName: e.target.value }))}
          />
        </Field>
        {mode === "live" ? (
          <Field label="Send from" htmlFor="au-sender">
            {senders === null ? (
              <p className="flex items-center gap-2 py-2 text-sm text-navy-700/60">
                <Loader2 size={14} className="animate-spin" /> Loading verified email settings…
              </p>
            ) : senders.length === 0 ? (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                No verified email setting yet — verify one in Email Settings, or nothing can be sent.
              </p>
            ) : (
              <select
                id="au-sender"
                className={inputClasses}
                value={settings.senderId ?? ""}
                onChange={(e) => setSettings((s) => ({ ...s, senderId: e.target.value || null }))}
              >
                <option value="">Default verified setting</option>
                {senders.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} — {s.fromEmail}
                    {s.isDefault ? " (default)" : ""}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <p className="self-end rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Mock mode — emails are only simulated.</p>
        )}
      </Card>

      {/* The rules */}
      {AUTOMATION_KINDS.map(({ kind, label, description }) => {
        const rule = settings.rules[kind];
        const expanded = open === kind;
        const announcement = isAnnouncementKind(kind);
        const options = announcement ? announcementOptionsOf(settings, kind) : null;
        const audience = options ? announcementAudience(data, options) : [];
        const previewContacts = announcement
          ? audience
          : kind === "hr_birthday_reminder"
            ? hrTeam
            : data.contacts.filter((c) => (kind === "birthday" ? c.dateOfBirth : c.joiningDate) && c.subscribed);
        const previewContent = announcement
          ? announcementEmailFor(settings, sampleAnnouncementGroup(kind), null, settings.senderName, companyNameOf(data))
          : applyAutomationTokens(rule.content, sampleAutomationTokens());
        const linkProblem = options ? meetingLinkProblem(options.meetingLink) : null;
        return (
          <Card key={kind}>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-3">
                <input type="checkbox" checked={rule.enabled} onChange={(e) => setRule(kind, { enabled: e.target.checked })} className="peer sr-only" />
                <span className="relative h-6 w-11 shrink-0 rounded-full bg-navy-950/15 transition after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-emerald-500 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-navy-950/40" />
                <span>
                  <span className="flex items-center gap-1.5 font-medium text-navy-950">
                    {announcement ? <Megaphone size={14} className="text-navy-700/60" /> : null}
                    {label}
                  </span>
                  <span className="block text-xs text-navy-700/60">{description}</span>
                </span>
              </label>
              {announcement ? (
                <span className="text-xs text-navy-700/60">
                  Goes to {audience.length} {options?.audience.type === "list" ? "on the list" : "employees"}
                </span>
              ) : null}
              <button type="button" onClick={() => setOpen(expanded ? null : kind)} className={cn(secondaryButton, "ml-auto")}>
                {expanded ? "Hide email" : "Edit email"}
              </button>
            </div>
            {kind === "hr_birthday_reminder" && rule.enabled && hrTeam.length === 0 ? (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Nobody has the HR role yet — give it to your HR people in Contacts, or this reminder has no one to go to.
              </p>
            ) : null}
            {announcement && rule.enabled && audience.length === 0 ? (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {options?.audience.type === "list"
                  ? "The chosen list has nobody who can receive email."
                  : "Nobody has the Employee, HR, Manager or Admin role yet — give your team those roles in Contacts, or pick a list."}
              </p>
            ) : null}
            {expanded ? (
              <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-2">
                <div className="min-w-0 space-y-3">
                  {announcement && options ? (
                    <div className="space-y-3 rounded-xl border border-navy-950/[0.07] bg-navy-950/[0.015] p-3">
                      <Field label="Send to" htmlFor={`au-${kind}-to`}>
                        <select
                          id={`au-${kind}-to`}
                          className={inputClasses}
                          value={options.audience.type === "list" ? (options.audience.listId ?? "") : ""}
                          onChange={(e) =>
                            setAnnouncement(kind, { audience: e.target.value ? { type: "list", listId: e.target.value } : { type: "all", listId: null } })
                          }
                        >
                          <option value="">All employees (Employee, HR, Manager or Admin role)</option>
                          {data.lists.map((l) => (
                            <option key={l.id} value={l.id}>
                              List: {l.name} ({l.contactIds.length})
                            </option>
                          ))}
                        </select>
                      </Field>
                      <p className="text-xs text-navy-700/60">
                        Everyone gets their own email (nobody sees anyone else&rsquo;s address). The person being celebrated doesn&rsquo;t get it, and several celebrations on one day go in one email.
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Celebration time" hint="(optional)" htmlFor={`au-${kind}-time`}>
                          <input
                            id={`au-${kind}-time`}
                            className={inputClasses}
                            maxLength={40}
                            placeholder="4:30 PM"
                            value={options.celebrationTime}
                            onChange={(e) => setAnnouncement(kind, { celebrationTime: e.target.value })}
                          />
                        </Field>
                        <Field label="Location" hint="(optional)" htmlFor={`au-${kind}-loc`}>
                          <input
                            id={`au-${kind}-loc`}
                            className={inputClasses}
                            maxLength={120}
                            placeholder="Conference Room"
                            value={options.location}
                            onChange={(e) => setAnnouncement(kind, { location: e.target.value })}
                          />
                        </Field>
                        <Field label="Meeting link" hint="(optional, for remote colleagues)" htmlFor={`au-${kind}-link`} className="sm:col-span-2">
                          <input
                            id={`au-${kind}-link`}
                            type="url"
                            className={cn(inputClasses, linkProblem && "border-red-300")}
                            maxLength={500}
                            placeholder="https://meet.google.com/…"
                            value={options.meetingLink}
                            onChange={(e) => setAnnouncement(kind, { meetingLink: e.target.value })}
                          />
                          {linkProblem ? <p className="mt-1 text-xs text-red-600">{linkProblem}</p> : null}
                        </Field>
                      </div>
                      <p className="text-xs text-navy-700/60">A line whose details are all empty (e.g. &ldquo;Join online:&rdquo; with no link) is left out of the email.</p>
                    </div>
                  ) : null}
                  <EmailStyleSwitch value={rule.content.style} onChange={(style) => setContent(kind, "style", style)} subject={rule.content.subject} />
                  <Field label="Subject" htmlFor={`au-${kind}-subject`}>
                    <input id={`au-${kind}-subject`} className={inputClasses} value={rule.content.subject} onChange={(e) => setContent(kind, "subject", e.target.value)} />
                  </Field>
                  <Field label="Preview text" hint="(after the subject in most inboxes)" htmlFor={`au-${kind}-pre`}>
                    <input id={`au-${kind}-pre`} className={inputClasses} value={rule.content.preheader} onChange={(e) => setContent(kind, "preheader", e.target.value)} />
                  </Field>
                  <Field label="Message" hint="(blank line = new paragraph)" htmlFor={`au-${kind}-body`}>
                    <textarea id={`au-${kind}-body`} rows={9} className={inputClasses} value={rule.content.body} onChange={(e) => setContent(kind, "body", e.target.value)} />
                  </Field>
                  <div className="text-xs text-navy-700/60">
                    <p className="font-medium text-navy-700/75">Tokens</p>
                    <p className="mt-1 flex flex-wrap gap-1.5">
                      {(announcement
                        ? ANNOUNCEMENT_TOKENS.filter((t) => kind === "anniversary_announcement" || t.token !== "years")
                        : [...MAILER_TOKENS.filter((t) => ["first_name", "last_name", "full_name", "company", "sender_name"].includes(t.token)), ...AUTOMATION_TOKENS]
                            .filter((t) => kind === "work_anniversary" || !t.token.startsWith("years"))
                            .filter((t) => kind === "hr_birthday_reminder" || !["celebrant_name", "celebrant_first_name", "birthday_date"].includes(t.token))
                      ).map((t) => (
                        <code key={t.token} title={t.label} className="rounded bg-navy-950/[0.05] px-1.5 py-0.5">{`{{${t.token}}}`}</code>
                      ))}
                    </p>
                    {kind === "hr_birthday_reminder" ? (
                      <p className="mt-1">Here {"{{first_name}}"} is the HR person reading it; {"{{celebrant_name}}"} is whose birthday it is.</p>
                    ) : null}
                    {announcement ? <p className="mt-1">Preview uses sample people (Rahul Sharma & Priya Singh).</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setRule(kind, { content: defaultAutomationContent(kind) })} className={secondaryButton}>
                      <RotateCcw size={14} /> Reset to the default text
                    </button>
                    <button type="button" onClick={() => void sendTest(kind)} disabled={testing !== null || Boolean(linkProblem)} className={secondaryButton}>
                      {testing === kind ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Send test to me
                    </button>
                  </div>
                  {testNote?.kind === kind ? (
                    <p className={cn("rounded-xl px-3 py-2 text-xs", testNote.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{testNote.text}</p>
                  ) : null}
                </div>
                <div className="min-w-0">
                  <EmailPreview kind={kind} content={previewContent} senderName={settings.senderName} event={null} contacts={previewContacts} />
                </div>
              </div>
            ) : null}
          </Card>
        );
      })}

      {/* Team announcement schedule */}
      <Card>
        <h2 className="flex items-center gap-2 font-medium text-navy-950">
          <Megaphone size={16} className="text-navy-700/60" /> Team announcements: when to send
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <Field label="Send at" hint="(India time)" htmlFor="au-send-at">
            <select id="au-send-at" className={inputClasses} value={schedule.sendAt} onChange={(e) => setSchedule({ sendAt: e.target.value })}>
              {SEND_AT_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {timeLabel(t)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="On a Sunday or company holiday" htmlFor="au-nonworking">
            <select
              id="au-nonworking"
              className={inputClasses}
              value={schedule.nonWorkingDay}
              onChange={(e) => setSchedule({ nonWorkingDay: e.target.value === "skip" ? "skip" : "next_working_day" })}
            >
              <option value="next_working_day">Send on the next working day</option>
              <option value="skip">Skip</option>
            </select>
          </Field>
          <Field label="Company name" hint="(shown as {{company_name}})">
            <p className="py-2 text-sm text-navy-700/75">
              {companyNameOf(data) || "Not set yet"} ·{" "}
              <button type="button" onClick={() => navigate({ name: "brand" })} className="underline underline-offset-2">
                Change in Company Profile
              </button>
            </p>
          </Field>
        </div>
        <p className="mt-2 text-xs text-navy-700/60">
          Holidays come from your{" "}
          <button type="button" onClick={() => navigate({ name: "holidays" })} className="underline underline-offset-2">
            Holiday Calendar
          </button>{" "}
          (optional holidays don&rsquo;t count). {announcementsOn ? null : "Switch on a team announcement above to use this."}
        </p>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy !== null || !dirty} className={primaryButton}>
          {busy === "save" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save automations
        </button>
        {dirty ? <span className="text-sm text-amber-700">Unsaved changes</span> : notice ? <span className="text-sm text-emerald-700">{notice}</span> : null}
      </div>

      {/* Run now: preview first, then confirm */}
      <Card>
        <h2 className="flex items-center gap-2 font-medium text-navy-950">
          <Play size={16} className="text-navy-700/60" /> Run now
        </h2>
        <p className="mt-1 text-sm text-navy-700/65">
          {mode === "live"
            ? "See what's due on the chosen day, then send it right away — the same as the daily job. Pick another date to test (e.g. someone's birthday). Already-sent emails are skipped."
            : "See what would be sent on the chosen day, then add it to the log as simulated."}
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field label="Day to process" htmlFor="au-date">
            <input id="au-date" type="date" className={inputClasses} value={runDate} onChange={(e) => setRunDate(e.target.value || today)} />
          </Field>
          <button type="button" onClick={loadPreview} disabled={busy !== null || dirty} className={secondaryButton}>
            {busy === "preview" ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />} Preview
          </button>
          <button
            type="button"
            onClick={resetDay}
            disabled={busy !== null || dirty}
            title="Testing only: forget what was already sent for this day, so it can be sent again"
            className="inline-flex items-center gap-1.5 pb-2 text-xs font-medium text-navy-700/60 underline underline-offset-2 hover:text-red-700 disabled:opacity-50"
          >
            {busy === "reset" ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />} Reset this day (testing)
          </button>
          {dirty ? <span className="pb-2 text-xs text-amber-700">Save your changes first.</span> : null}
        </div>

        {preview ? (
          <div className="mt-4 space-y-3 rounded-xl border border-navy-950/[0.08] bg-navy-950/[0.02] p-4">
            <p className="text-sm font-medium text-navy-950">{formatMailerDate(preview.date)} — what would go</p>
            {preview.note ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{preview.note}{preview.nextWorkingDay ? ` (${formatMailerDate(preview.nextWorkingDay)})` : ""}</p> : null}
            {preview.personal.length === 0 && preview.announcements.length === 0 ? (
              <p className="text-sm text-navy-700/70">Nothing is due on this day (or it was already sent). Check that the automation is switched on and the contacts have the dates.</p>
            ) : null}
            {preview.personal.map((p) => (
              <p key={p.kind} className="text-sm text-navy-800">
                <strong>{KIND_LABEL[p.kind]}</strong>: {p.count} email{p.count === 1 ? "" : "s"} — {p.names.join(", ")}
              </p>
            ))}
            {preview.announcements.map((a) => (
              <div key={a.kind} className="text-sm text-navy-800">
                <p>
                  <strong>{KIND_LABEL[a.kind]}</strong>: {a.recipientCount} employee{a.recipientCount === 1 ? "" : "s"} will get one email
                  {a.alreadySent ? ` (${a.alreadySent} already got it)` : ""}
                </p>
                <ul className="mt-1 list-disc pl-5 text-xs text-navy-700/80">
                  {a.celebrants.map((c) => (
                    <li key={`${c.name}-${c.date}`}>
                      {c.name}
                      {a.kind === "anniversary_announcement" ? ` — ${c.years} year${c.years === 1 ? "" : "s"}` : ""}
                      {c.date !== preview.date ? ` (${formatMailerDate(c.date)})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button type="button" onClick={runNow} disabled={busy !== null || previewTotal === 0} className={primaryButton}>
                {busy === "run" ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
                {mode === "live" ? `Confirm & send ${previewTotal} email${previewTotal === 1 ? "" : "s"}` : "Confirm & simulate"}
              </button>
              <button type="button" onClick={() => setPreview(null)} className={secondaryButton}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {notice && !dirty && notice.includes("reset") ? <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p> : null}
        {lastRun ? (
          <p className="mt-3 rounded-xl bg-navy-950/[0.04] px-3 py-2 text-sm text-navy-800">
            {formatMailerDate(lastRun.date)}:{" "}
            {lastRun.entries.length === 0
              ? "nothing due (or already sent)."
              : (() => {
                  const sent = lastRun.entries.reduce((n, e) => n + (e.sentCount ?? (e.status === "sent" || e.status === "simulated" ? 1 : 0)), 0);
                  const failed = lastRun.entries.reduce((n, e) => n + (e.failedCount ?? (e.status === "failed" ? 1 : 0)), 0);
                  return `${sent} ${mode === "live" ? "sent" : "simulated"}, ${failed} failed — see the log below.`;
                })()}
          </p>
        ) : null}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* Upcoming */}
        <Card>
          <h2 className="flex items-center gap-2 font-medium text-navy-950">
            <CalendarClock size={16} className="text-navy-700/60" /> Next 30 days
          </h2>
          {upcoming.length === 0 ? (
            <EmptyState title="Nothing coming up">Add dates of birth and joining dates to contacts.</EmptyState>
          ) : (
            <ul className="mt-3 divide-y divide-navy-950/[0.06]">
              {upcoming.map((u) => (
                <li key={`${u.kind}-${u.contact.id}`} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-24 shrink-0 text-navy-700/70">{u.date === today ? "Today" : formatMailerDate(u.date).replace(/ \d{4}$/, "")}</span>
                  <span className="min-w-0 flex-1 truncate text-navy-950">{contactDisplayName(u.contact)}</span>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", u.kind === "birthday" ? "bg-pink-50 text-pink-800" : "bg-teal-50 text-teal-800")}>
                    {u.kind === "birthday" ? "🎂 Birthday" : `🎉 ${u.years} yr${u.years === 1 ? "" : "s"}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Log */}
        <Card>
          <h2 className="flex items-center gap-2 font-medium text-navy-950">
            <ScrollText size={16} className="text-navy-700/60" /> Log
          </h2>
          {log.length === 0 ? (
            <EmptyState title="Nothing sent yet" />
          ) : (
            <div className="mt-3 max-h-96 overflow-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="text-xs text-navy-700/60">
                  <tr>
                    <th className="py-1.5 pr-2 font-medium">When</th>
                    <th className="py-1.5 pr-2 font-medium">Email</th>
                    <th className="py-1.5 pr-2 font-medium">For</th>
                    <th className="py-1.5 pr-2 font-medium">To</th>
                    <th className="py-1.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-950/[0.06]">
                  {log.slice(0, 100).map((e) => (
                    <tr key={e.key} className="align-top">
                      <td className="py-1.5 pr-2 text-xs text-navy-700/70">{formatDateTime(e.at)}</td>
                      <td className="py-1.5 pr-2">{KIND_LABEL[e.kind] ?? e.kind}</td>
                      <td className="py-1.5 pr-2">{e.contactName}</td>
                      <td className="py-1.5 pr-2 text-xs text-navy-700/80">
                        {e.recipientEmail}
                        {e.sentCount !== undefined ? <span className="block text-navy-700/55">{e.sentCount} sent · {e.failedCount ?? 0} failed</span> : null}
                      </td>
                      <td className="py-1.5">
                        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium capitalize", STATUS_STYLE[e.status])}>{e.status}</span>
                        {e.error ? <p className="mt-1 text-xs text-red-700">{e.error}</p> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
