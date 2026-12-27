"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Link2, Loader2, Save, Trash2 } from "lucide-react";

import type { LinkedInConfigView } from "@/services/mailer/social-accounts";
import { useMailerStatus } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import { clearLinkedInConfigAction, loadLinkedInConfigAction, saveLinkedInConfigAction } from "@/features/mailer/social-actions";
import { Card, ErrorText, Field, dangerButton, inputClasses, primaryButton, secondaryButton } from "@/features/mailer/components/ui";
import { A, CopyBox, Step } from "@/features/mailer/components/settings-steps";
import { formatMailerDate } from "@/lib/mailer/tokens";

/** An API route (a full page load to LinkedIn), not a Next.js page. */
const CONNECT_URL = ["", "api", "mailer", "social", "connect", "linkedin"].join("/");
const EMPTY = { clientId: "", clientSecret: "", apiVersion: "" };

/**
 * Event Mailer → LinkedIn Settings. The LinkedIn developer app that
 * connecting and posting use, with where each value comes from. Saved per
 * company (Client Secret encrypted, never shown again); left empty, the
 * server's LINKEDIN_* .env values apply.
 */
export function LinkedInSettingsView() {
  const { mode } = useMailerStatus();
  const navigate = useMailerNav();
  const [config, setConfig] = useState<LinkedInConfigView | null>(null);
  const [connectedAs, setConnectedAs] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState<"load" | "save" | "clear" | null>("load");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  const load = useCallback(async () => {
    setBusy("load");
    const r = await loadLinkedInConfigAction();
    setBusy(null);
    if (!r.success) return setError(r.error);
    setConfig(r.data.config);
    setConnectedAs(r.data.connectedAs);
    setExpiresAt(r.data.expiresAt);
    setForm({ ...EMPTY, clientId: r.data.config.clientId, apiVersion: r.data.config.apiVersion });
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    if (mode === "live") void load();
    else setBusy(null);
  }, [load, mode]);

  if (mode !== "live") {
    return (
      <Card>
        <p className="font-medium text-navy-950">LinkedIn Settings work in live mode</p>
        <p className="mt-1 text-sm text-navy-700/70">They connect your real LinkedIn profile, so they&rsquo;re off in mock mode.</p>
      </Card>
    );
  }

  const redirectUrl = `${origin}/api/mailer/social/callback/linkedin`;
  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const flash = (text: string) => {
    setError(null);
    setDone(text);
    window.setTimeout(() => setDone(null), 4000);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy("save");
    const r = await saveLinkedInConfigAction(form);
    setBusy(null);
    if (!r.success) return setError(r.error);
    setConfig(r.data);
    setForm((f) => ({ ...f, clientSecret: "" }));
    flash("LinkedIn settings saved.");
  }

  async function clear() {
    if (!confirm("Remove the saved LinkedIn settings? The server's own settings (if any) will be used instead.")) return;
    setBusy("clear");
    const r = await clearLinkedInConfigAction();
    setBusy(null);
    if (!r.success) return setError(r.error);
    setConfig(r.data);
    setForm(EMPTY);
    flash("Saved settings removed.");
  }

  const ready = Boolean(config && ((config.clientId && config.clientSecretSet) || (!config.saved && config.serverConfigured)));

  return (
    <div className="space-y-4">
      {/* Status */}
      <Card className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-navy-950">
            {busy === "load"
              ? "Loading…"
              : connectedAs
                ? `LinkedIn connected as ${connectedAs}${expiresAt ? ` · until ${formatMailerDate(expiresAt.slice(0, 10))}` : ""}`
                : "LinkedIn isn't connected yet"}
          </p>
          <p className="mt-0.5 text-xs text-navy-700/60">
            {!config
              ? " "
              : config.saved && config.clientId
                ? "Using the LinkedIn app saved on this page."
                : config.serverConfigured
                  ? "Using the LinkedIn app set on the server (.env). Save your own below to replace it."
                  : "Add your LinkedIn app details below (steps 1–3), then connect in step 4."}
          </p>
        </div>
        {connectedAs ? (
          <button type="button" className={secondaryButton} onClick={() => navigate({ name: "social" })}>
            Go to Social posts
          </button>
        ) : null}
      </Card>

      {done ? (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckCircle2 size={16} /> {done}
        </p>
      ) : null}
      <ErrorText>{error}</ErrorText>

      {/* Step 1 */}
      <Step n={1} title="Create the LinkedIn app">
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Open <A href="https://www.linkedin.com/developers/apps">linkedin.com/developers/apps</A> → <b>Create app</b>.
          </li>
          <li>
            Give it a name, pick your company&rsquo;s <b>LinkedIn Page</b> (LinkedIn needs one to create an app), add a privacy policy URL and a square <b>App logo</b> (at least 100px), accept the terms and create it.
          </li>
          <li>
            In the <b>Products</b> tab, <b>Request access</b> to <b>Sign In with LinkedIn using OpenID Connect</b> and <b>Share on LinkedIn</b>. Both are usually granted right away.
          </li>
        </ol>
      </Step>

      {/* Step 2 */}
      <Step n={2} title="Add the redirect URL">
        <p>
          In the <b>Auth</b> tab → <b>OAuth 2.0 settings</b> → <b>Authorized redirect URLs for your app</b>, click <b>Add redirect URL</b> and paste exactly (one URL per box):
        </p>
        <CopyBox value={redirectUrl} />
        <p>
          Using both your computer and the live site? Add each address in its own box — e.g. <code className="rounded bg-navy-950/[0.05] px-1">http://localhost:3000/…</code> and{" "}
          <code className="rounded bg-navy-950/[0.05] px-1">https://your-site/…</code>. LinkedIn accepts http for localhost.
        </p>
      </Step>

      {/* Step 3 */}
      <Step n={3} title="Enter the app details">
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client ID" htmlFor="li-client-id" hint="Auth tab → Application credentials → Client ID">
              <input id="li-client-id" autoComplete="off" className={inputClasses} value={form.clientId} onChange={set("clientId")} placeholder="e.g. 86abcd1234efgh" />
            </Field>
            <Field label="Client Secret" htmlFor="li-client-secret" hint="Auth tab → Primary Client Secret (click the eye to show)">
              <input
                id="li-client-secret"
                type="password"
                autoComplete="new-password"
                className={inputClasses}
                value={form.clientSecret}
                onChange={set("clientSecret")}
                placeholder={config?.clientSecretSet ? "•••••••• saved — leave empty to keep it" : "Starts with WPL_ on newer apps"}
              />
            </Field>
          </div>
          <details className="group text-sm">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-navy-700/70">
              <ChevronDown size={14} className="transition group-open:rotate-180" /> Advanced
            </summary>
            <div className="mt-3 max-w-xs">
              <Field label="LinkedIn API version" htmlFor="li-version" hint="Optional, year + month, e.g. 202510">
                <input id="li-version" inputMode="numeric" autoComplete="off" className={inputClasses} value={form.apiVersion} onChange={set("apiVersion")} placeholder="Automatic" />
              </Field>
            </div>
          </details>
          <p className="text-xs text-navy-700/55">The Client Secret is encrypted before it&rsquo;s saved and is never shown again. Never share it or paste it in chat.</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={primaryButton} disabled={busy !== null}>
              {busy === "save" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save settings
            </button>
            {config?.saved ? (
              <button type="button" className={dangerButton} onClick={clear} disabled={busy !== null}>
                <Trash2 size={15} /> Remove saved settings
              </button>
            ) : null}
          </div>
        </form>
      </Step>

      {/* Step 4 */}
      <Step n={4} title="Connect LinkedIn">
        <p>
          Opens LinkedIn&rsquo;s login. Sign in with the profile the posts should come from and click <b>Allow</b>. Posts go to that member&rsquo;s own profile (not a Company Page). The connection lasts about 60 days — then just connect again.
        </p>
        <a href={CONNECT_URL} aria-disabled={!ready} className={`${primaryButton} mt-3 ${ready ? "" : "pointer-events-none opacity-50"}`}>
          <Link2 size={15} /> {connectedAs ? "Reconnect LinkedIn" : "Connect LinkedIn"}
        </a>
        {!ready ? <p className="mt-2 text-xs text-navy-700/55">Save the Client ID and Client Secret first.</p> : null}
      </Step>

      {/* Step 5 */}
      <Step n={5} title="Post">
        <p>
          Go to{" "}
          <button type="button" className="font-medium text-navy-950 underline underline-offset-2" onClick={() => navigate({ name: "social" })}>
            Social posts
          </button>
          , pick a day with a birthday or work anniversary, check the card and caption, tick <b>LinkedIn</b> and click <b>Post now</b>.
        </p>
      </Step>
    </div>
  );
}
