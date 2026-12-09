"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Copy, ExternalLink, KeyRound, Link2, Loader2, Save, Trash2 } from "lucide-react";

import type { InstagramConfigView } from "@/services/mailer/social-accounts";
import { useMailerStatus } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import {
  clearInstagramConfigAction,
  connectInstagramTokenAction,
  loadInstagramConfigAction,
  saveInstagramConfigAction,
} from "@/features/mailer/social-actions";
import { Card, ErrorText, Field, dangerButton, inputClasses, primaryButton, secondaryButton } from "@/features/mailer/components/ui";

/** An API route (a full page load to Meta), not a Next.js page. */
const CONNECT_URL = ["", "api", "mailer", "social", "connect", "instagram"].join("/");
const EMPTY = { appId: "", appSecret: "", configId: "", accountId: "", graphVersion: "" };

/**
 * Event Mailer → Instagram Settings. The Meta app details Instagram posting
 * needs, with where each one comes from. Saved per company (App Secret
 * encrypted, never shown again); left empty, the server's .env values apply.
 */
export function InstagramSettingsView() {
  const { mode } = useMailerStatus();
  const navigate = useMailerNav();
  const [config, setConfig] = useState<InstagramConfigView | null>(null);
  const [connectedAs, setConnectedAs] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [token, setToken] = useState({ token: "", accountId: "" });
  const [busy, setBusy] = useState<"load" | "save" | "clear" | "token" | null>("load");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  const load = useCallback(async () => {
    setBusy("load");
    const r = await loadInstagramConfigAction();
    setBusy(null);
    if (!r.success) return setError(r.error);
    setConfig(r.data.config);
    setConnectedAs(r.data.connectedAs);
    setForm({ ...EMPTY, appId: r.data.config.appId, configId: r.data.config.configId, accountId: r.data.config.accountId, graphVersion: r.data.config.graphVersion });
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    if (mode === "live") void load();
    else setBusy(null);
  }, [load, mode]);

  if (mode !== "live") {
    return (
      <Card>
        <p className="font-medium text-navy-950">Instagram Settings work in live mode</p>
        <p className="mt-1 text-sm text-navy-700/70">They connect your real Instagram account, so they&rsquo;re off in mock mode.</p>
      </Card>
    );
  }

  const redirectUrl = `${origin}/api/mailer/social/callback/instagram`;
  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const flash = (text: string) => {
    setError(null);
    setDone(text);
    window.setTimeout(() => setDone(null), 4000);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy("save");
    const r = await saveInstagramConfigAction(form);
    setBusy(null);
    if (!r.success) return setError(r.error);
    setConfig(r.data);
    setForm((f) => ({ ...f, appSecret: "" }));
    flash("Instagram settings saved.");
  }

  async function clear() {
    if (!confirm("Remove the saved Instagram settings? The server's own settings (if any) will be used instead.")) return;
    setBusy("clear");
    const r = await clearInstagramConfigAction();
    setBusy(null);
    if (!r.success) return setError(r.error);
    setConfig(r.data);
    setForm(EMPTY);
    flash("Saved settings removed.");
  }

  async function connectWithToken(e: React.FormEvent) {
    e.preventDefault();
    setBusy("token");
    const r = await connectInstagramTokenAction(token);
    setBusy(null);
    if (!r.success) return setError(r.error);
    setToken({ token: "", accountId: "" });
    setConnectedAs(r.data.name);
    flash(`Connected as ${r.data.name}.`);
  }

  const ready = Boolean(config && ((config.appId && config.appSecretSet) || (!config.saved && config.serverConfigured)));

  return (
    <div className="space-y-4">
      {/* Status */}
      <Card className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-navy-950">
            {busy === "load" ? "Loading…" : connectedAs ? `Instagram connected as ${connectedAs}` : "Instagram isn't connected yet"}
          </p>
          <p className="mt-0.5 text-xs text-navy-700/60">
            {!config
              ? " "
              : config.saved && config.appId
                ? "Using the Meta app saved on this page."
                : config.serverConfigured
                  ? "Using the Meta app set on the server (.env). Save your own below to replace it."
                  : "Add your Meta app details below (steps 1–3), then connect in step 4."}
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
      <Step n={1} title="Get your Instagram account ready">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            In the Instagram app: <b>Settings → Account type and tools → Switch to professional account</b> (Business or Creator). Personal accounts can&rsquo;t post through the API.
          </li>
          <li>
            Add it to your Meta Business portfolio: <A href="https://business.facebook.com/settings/instagram-account-v2s">Business settings → Accounts → Instagram accounts → Add</A>.
          </li>
        </ul>
      </Step>

      {/* Step 2 */}
      <Step n={2} title="Create the Meta app">
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Open <A href="https://developers.facebook.com/apps">developers.facebook.com/apps</A> → <b>Create app</b> → use case <b>Manage messaging &amp; content on Instagram</b> → link your Business portfolio.
          </li>
          <li>
            <b>Use cases → Instagram API → Customize → API setup with Facebook login</b> (shown as &ldquo;Unified login&rdquo; on newer apps).
          </li>
          <li>
            Under <b>Facebook Login for Business → Configurations → Create configuration</b>: login variation <b>General</b>, token type <b>System-user access token</b>, assets: your <b>Instagram account</b>, permissions:{" "}
            <code className="rounded bg-navy-950/[0.05] px-1">instagram_basic</code>, <code className="rounded bg-navy-950/[0.05] px-1">instagram_content_publish</code>,{" "}
            <code className="rounded bg-navy-950/[0.05] px-1">business_management</code>.
          </li>
          <li>
            In the configuration&rsquo;s <b>Redirect URL</b> (and in <b>Facebook Login for Business → Settings → Valid OAuth Redirect URIs</b>) add exactly:
            <CopyBox value={redirectUrl} />
            Meta only accepts <b>https</b> — for testing on your computer use a tunnel link (cloudflared) instead of localhost.
          </li>
        </ol>
      </Step>

      {/* Step 3 */}
      <Step n={3} title="Enter the app details">
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="App ID" htmlFor="ig-app-id" hint="App settings → Basic → App ID">
              <input id="ig-app-id" inputMode="numeric" autoComplete="off" className={inputClasses} value={form.appId} onChange={set("appId")} placeholder="e.g. 1730265768670098" />
            </Field>
            <Field label="App Secret" htmlFor="ig-app-secret" hint="App settings → Basic → App secret → Show">
              <input
                id="ig-app-secret"
                type="password"
                autoComplete="new-password"
                className={inputClasses}
                value={form.appSecret}
                onChange={set("appSecret")}
                placeholder={config?.appSecretSet ? "•••••••• saved — leave empty to keep it" : "32 letters and numbers"}
              />
            </Field>
            <Field label="Configuration ID" htmlFor="ig-config-id" hint="Facebook Login for Business → Configurations">
              <input id="ig-config-id" inputMode="numeric" autoComplete="off" className={inputClasses} value={form.configId} onChange={set("configId")} placeholder="Needed for the Connect button" />
            </Field>
            <Field label="Instagram Account ID" htmlFor="ig-account-id" hint="Optional · Business settings → Instagram accounts">
              <input id="ig-account-id" inputMode="numeric" autoComplete="off" className={inputClasses} value={form.accountId} onChange={set("accountId")} placeholder="About 17 digits" />
            </Field>
          </div>
          <details className="group text-sm">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-navy-700/70">
              <ChevronDown size={14} className="transition group-open:rotate-180" /> Advanced
            </summary>
            <div className="mt-3 max-w-xs">
              <Field label="Graph API version" htmlFor="ig-version" hint="Optional, e.g. v23.0">
                <input id="ig-version" autoComplete="off" className={inputClasses} value={form.graphVersion} onChange={set("graphVersion")} placeholder="Latest" />
              </Field>
            </div>
          </details>
          <p className="text-xs text-navy-700/55">The App Secret is encrypted before it&rsquo;s saved and is never shown again. Never share it or paste it in chat.</p>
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
      <Step n={4} title="Connect Instagram">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-navy-950/[0.08] p-4">
            <p className="font-medium text-navy-950">Option A · Log in with Meta</p>
            <p className="mt-1 text-sm text-navy-700/70">
              Opens Meta&rsquo;s login. Choose <b>Continue with Facebook</b>, pick your Instagram account and confirm. Needs steps 2–3 done and this page opened on its https address.
            </p>
            <a
              href={CONNECT_URL}
              aria-disabled={!ready}
              className={`${primaryButton} mt-3 ${ready ? "" : "pointer-events-none opacity-50"}`}
            >
              <Link2 size={15} /> Connect with Meta
            </a>
            {!ready ? <p className="mt-2 text-xs text-navy-700/55">Save the App ID and App Secret first.</p> : null}
          </div>

          <form onSubmit={connectWithToken} className="rounded-xl border border-navy-950/[0.08] p-4">
            <p className="font-medium text-navy-950">Option B · Paste an access token</p>
            <p className="mt-1 text-sm text-navy-700/70">
              No login popup. Get a token that doesn&rsquo;t expire from{" "}
              <A href="https://business.facebook.com/settings/system-users">Business settings → Users → System users</A> → <b>Add assets</b> (your Instagram account + the app) →{" "}
              <b>Generate token</b> with <code className="rounded bg-navy-950/[0.05] px-1">instagram_basic</code> + <code className="rounded bg-navy-950/[0.05] px-1">instagram_content_publish</code>.
            </p>
            <div className="mt-3 space-y-3">
              <Field label="Access token" htmlFor="ig-token">
                <input
                  id="ig-token"
                  type="password"
                  autoComplete="off"
                  className={inputClasses}
                  value={token.token}
                  onChange={(e) => setToken((t) => ({ ...t, token: e.target.value }))}
                  placeholder="EAA…"
                />
              </Field>
              <Field label="Instagram Account ID" htmlFor="ig-token-account" hint="Optional — found automatically">
                <input
                  id="ig-token-account"
                  inputMode="numeric"
                  autoComplete="off"
                  className={inputClasses}
                  value={token.accountId}
                  onChange={(e) => setToken((t) => ({ ...t, accountId: e.target.value }))}
                  placeholder="About 17 digits"
                />
              </Field>
              <button type="submit" className={secondaryButton} disabled={busy !== null || !token.token.trim()}>
                {busy === "token" ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} Check &amp; connect
              </button>
              <p className="text-xs text-navy-700/55">The token is checked with Meta, then stored encrypted. It isn&rsquo;t shown again.</p>
            </div>
          </form>
        </div>
      </Step>

      {/* Step 5 */}
      <Step n={5} title="Post">
        <p>
          Go to <button type="button" className="font-medium text-navy-950 underline underline-offset-2" onClick={() => navigate({ name: "social" })}>Social posts</button>, pick a day with a birthday or work anniversary, check the card and caption, tick <b>Instagram</b> and click <b>Post now</b>. Meta allows up to 100 posts a day per account.
        </p>
      </Step>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-sm font-semibold text-gold-600">{n}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-navy-950">{title}</p>
          <div className="mt-2 text-sm leading-relaxed text-navy-700/80">{children}</div>
        </div>
      </div>
    </Card>
  );
}

function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-medium text-navy-950 underline underline-offset-2">
      {children}
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}

function CopyBox({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="my-2 flex items-center gap-2 rounded-xl border border-navy-950/10 bg-navy-950/[0.03] px-3 py-2">
      <code className="min-w-0 flex-1 truncate text-xs text-navy-950">{value || "…"}</code>
      <button
        type="button"
        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-navy-800"
        onClick={async () => {
          await navigator.clipboard.writeText(value).catch(() => undefined);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? <CheckCircle2 size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
