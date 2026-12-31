"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, Save } from "lucide-react";

import { useHr } from "@/features/hr/components/hr-provider";
import { saveHrSettingsAction, syncAllEmployeesAction } from "@/features/hr/actions";
import type { HrSettings } from "@/lib/hr/settings";
import { useMailerStatus } from "@/features/mailer/mailer-provider";
import { Card, ErrorText, Field, inputClasses, primaryButton, secondaryButton } from "@/features/mailer/components/ui";

function timezones(current: string): string[] {
  let list: string[] = [];
  try {
    list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    list = [];
  }
  return [...new Set(["Asia/Kolkata", current, ...list])];
}

/** HR Settings: timezone for onboarding emails, HR / IT contacts, and copying employees to the Mailer contacts. */
export function HrSettingsView() {
  const { snapshot, setSettings } = useHr();
  const { mode } = useMailerStatus();
  const [form, setForm] = useState<HrSettings>(snapshot.settings);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const zones = useMemo(() => timezones(form.timezone), [form.timezone]);
  const set = <K extends keyof HrSettings>(key: K, value: HrSettings[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    const r = await saveHrSettingsAction(form);
    setSaving(false);
    if (!r.success) return setError(r.error);
    setSettings(r.data);
    setForm(r.data);
    setNotice("HR settings saved.");
  }

  async function syncNow() {
    setError(null);
    setNotice(null);
    setSyncing(true);
    const r = await syncAllEmployeesAction();
    setSyncing(false);
    if (!r.success) return setError(r.error);
    const s = r.data;
    if (s.status === "synced") setNotice(`Mailer contacts: ${s.added} added, ${s.updated} updated.`);
    else if (s.status === "failed") setError(s.error);
    else setNotice("Mock mode keeps contacts in this browser, so nothing was copied.");
  }

  return (
    <form onSubmit={save} className="max-w-3xl space-y-4">
      <Card className="grid gap-4 sm:grid-cols-2">
        <Field label="Timezone" hint="(onboarding emails are timed in it)" htmlFor="hr-tz">
          <select id="hr-tz" className={inputClasses} value={form.timezone} onChange={(e) => set("timezone", e.target.value)}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </Field>
        <div />
        <Field label="HR contact name" htmlFor="hr-name">
          <input id="hr-name" className={inputClasses} maxLength={120} value={form.hrContactName} onChange={(e) => set("hrContactName", e.target.value)} />
        </Field>
        <Field label="HR contact email" hint="({{hr_contact_email}})" htmlFor="hr-email">
          <input id="hr-email" type="email" className={inputClasses} value={form.hrContactEmail} onChange={(e) => set("hrContactEmail", e.target.value)} />
        </Field>
        <Field label="IT support email" htmlFor="hr-it">
          <input id="hr-it" type="email" className={inputClasses} value={form.itSupportEmail} onChange={(e) => set("itSupportEmail", e.target.value)} />
        </Field>
      </Card>

      <Card>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1" checked={form.syncToContacts} onChange={(e) => set("syncToContacts", e.target.checked)} />
          <span>
            <span className="font-medium text-navy-950">Copy employees to the Mailer contacts</span>
            <span className="mt-0.5 block text-navy-700/65">
              Active employees are added (or updated) in Contacts by work email, with the Employee role, their joining date and birthday — so
              birthday and work-anniversary emails work without entering people twice. Nothing is removed from Contacts.
              {mode !== "live" ? " (Mock mode keeps contacts in this browser, so nothing is copied.)" : ""}
            </span>
          </span>
        </label>
        <button type="button" onClick={() => void syncNow()} disabled={syncing || mode !== "live"} className={`${secondaryButton} mt-3`}>
          {syncing ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Copy all now
        </button>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save HR settings
        </button>
        {notice ? (
          <p className="flex items-center gap-1.5 text-sm text-emerald-700">
            <CheckCircle2 size={15} aria-hidden="true" /> {notice}
          </p>
        ) : null}
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
