"use client";

import { useMemo, useState } from "react";
import { Building2, CheckCircle2, Loader2, Palette, Save } from "lucide-react";

import { COMPANY_ADDRESS_MAX, COMPANY_NAME_MAX, companyProfileOf } from "@/lib/mailer/company";
import { useMailer } from "@/features/mailer/mailer-provider";
import { BrandSettingsView } from "@/features/mailer/components/brand-settings-view";
import { Card, ErrorText, Field, inputClasses, primaryButton } from "@/features/mailer/components/ui";

/**
 * Company Profile: the company's own details (name, address — kept once
 * here, not on every contact) and its Brand Settings (logo, colours).
 * Emails use the details through {{company_name}} / {{company_address}}
 * (lib/mailer/tokens.ts), team announcements and social cards too.
 */
export function CompanyProfileView() {
  return (
    <div className="space-y-8">
      <section aria-labelledby="company-details-heading">
        <h2 id="company-details-heading" className="mb-3 flex items-center gap-2 text-base font-semibold text-navy-950">
          <Building2 size={17} aria-hidden="true" /> Company Details
        </h2>
        <CompanyDetailsCard />
      </section>
      <section aria-labelledby="brand-settings-heading">
        <h2 id="brand-settings-heading" className="mb-3 flex items-center gap-2 text-base font-semibold text-navy-950">
          <Palette size={17} aria-hidden="true" /> Brand settings
        </h2>
        <BrandSettingsView />
      </section>
    </div>
  );
}

function CompanyDetailsCard() {
  const { data, run } = useMailer();
  const saved = useMemo(() => companyProfileOf(data), [data]);
  const [name, setName] = useState(saved?.name ?? "");
  const [address, setAddress] = useState(saved?.address ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const changed = name.trim() !== (saved?.name ?? "") || address.trim() !== (saved?.address ?? "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!name.trim()) return setError("Enter your company name.");
    setSaving(true);
    const result = await run((repo) => repo.saveCompanyProfile({ name, address }));
    setSaving(false);
    if (!result.ok) return setError(result.error);
    setName(result.value.name);
    setAddress(result.value.address);
    setNotice("Company details saved — emails now use them.");
  }

  return (
    <Card>
      <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
        <Field label="Company Name" htmlFor="cp-name">
          <input
            id="cp-name"
            className={inputClasses}
            maxLength={COMPANY_NAME_MAX}
            placeholder="Krushna53"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="organization"
            required
          />
        </Field>
        <Field label="Address" hint="(optional)" htmlFor="cp-address" className="md:row-span-2">
          <textarea
            id="cp-address"
            className={`${inputClasses} min-h-[96px]`}
            maxLength={COMPANY_ADDRESS_MAX}
            placeholder={"Office 12, Business Park\nMumbai 400051"}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            autoComplete="street-address"
          />
        </Field>
        <div className="text-xs text-navy-700/60">
          Write <code className="rounded bg-navy-950/[0.05] px-1">{"{{company_name}}"}</code> or{" "}
          <code className="rounded bg-navy-950/[0.05] px-1">{"{{company_address}}"}</code> in any campaign, birthday, work-anniversary or
          event email and it&rsquo;s filled in from here.
        </div>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <button type="submit" disabled={saving || !changed} className={primaryButton}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            Save company details
          </button>
          {notice ? (
            <p className="flex items-center gap-1.5 text-sm text-emerald-700">
              <CheckCircle2 size={15} aria-hidden="true" /> {notice}
            </p>
          ) : null}
        </div>
        <div className="md:col-span-2">
          <ErrorText>{error}</ErrorText>
        </div>
      </form>
    </Card>
  );
}
