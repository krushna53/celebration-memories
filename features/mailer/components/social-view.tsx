"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, ImageIcon, Link2, Loader2, RefreshCw, Save, Send, Share2, Undo2, X } from "lucide-react";

import { SOCIAL_PROVIDERS, SOCIAL_TOKENS, CAPTION_MAX, type SocialPost, type SocialProvider, type SocialSettings } from "@/lib/mailer/social";
import { todayIn } from "@/lib/mailer/automations";
import { formatMailerDate } from "@/lib/mailer/tokens";
import { useMailer } from "@/features/mailer/mailer-provider";
import { useMailerNav } from "@/features/mailer/mailer-nav";
import {
  disconnectSocialAction,
  loadSocialAction,
  publishSocialPostAction,
  redrawSocialCardAction,
  saveSocialSettingsAction,
  setSocialPostStatusAction,
  updateSocialCaptionAction,
  type SocialPageData,
} from "@/features/mailer/social-actions";
import { LeftOutNote } from "@/features/mailer/components/left-out-note";
import { Card, ErrorText, Field, inputClasses, primaryButton, secondaryButton } from "@/features/mailer/components/ui";
import { cn } from "@/lib/utils";

const LABEL: Record<SocialProvider, string> = { linkedin: "LinkedIn", instagram: "Instagram" };

/**
 * Event Mailer → Social posts: on a colleague's birthday or work anniversary
 * a draft post (card image + caption) is ready here; an admin checks it and
 * posts it to the connected LinkedIn profile and/or Instagram account.
 * Nothing is posted without "Post now".
 */
export function SocialView() {
  const { mode } = useMailer();
  const navigate = useMailerNav();
  const today = todayIn(Date.now());
  const [date, setDate] = useState(today);
  const [page, setPage] = useState<SocialPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Coming back from LinkedIn/Instagram: show how connecting went, then tidy the URL.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const connected = q.get("social_connected");
    const failed = q.get("social_error");
    if (connected === "linkedin" || connected === "instagram") setNotice({ ok: true, text: `${LABEL[connected]} connected.` });
    else if (failed) setNotice({ ok: false, text: failed });
    if (connected || failed) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await loadSocialAction({ date }).catch(() => ({ success: false as const, error: "Couldn't reach the server. Please try again." }));
    setLoading(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setError(null);
    setPage(result.data);
  }, [date]);

  useEffect(() => {
    if (mode === "live") void load();
    else setLoading(false);
  }, [load, mode]);

  if (mode !== "live") {
    return (
      <Card>
        <p className="font-medium text-navy-950">Social posts work in live mode</p>
        <p className="mt-1 text-sm text-navy-700/70">They post to your real LinkedIn and Instagram accounts, so they&rsquo;re off in mock mode.</p>
      </Card>
    );
  }

  const replacePost = (post: SocialPost) => setPage((p) => (p ? { ...p, posts: p.posts.map((x) => (x.id === post.id ? post : x)) } : p));
  const connected = (page?.accounts ?? []).filter((a) => a.connected).map((a) => a.provider);

  return (
    <div className="space-y-4">
      {notice ? (
        notice.ok ? (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <CheckCircle2 size={16} /> {notice.text}
          </p>
        ) : (
          <ErrorText>{notice.text}</ErrorText>
        )
      ) : null}
      <ErrorText>{error}</ErrorText>

      {/* Accounts */}
      <div className="grid gap-3 sm:grid-cols-2">
        {SOCIAL_PROVIDERS.map(({ provider, label }) => {
          const account = page?.accounts.find((a) => a.provider === provider);
          return (
            <Card key={provider} className="flex flex-wrap items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-950/[0.05] text-navy-800">
                <Share2 size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-navy-950">{label}</p>
                <p className="truncate text-xs text-navy-700/60">
                  {!account
                    ? "…"
                    : !account.configured
                      ? provider === "instagram"
                        ? "Not set up yet — add your Meta app in Instagram Settings."
                        : "Not set up yet — add your LinkedIn app in LinkedIn Settings."
                      : account.connected
                        ? `Connected as ${account.name}${account.expiresAt ? ` · until ${formatMailerDate(account.expiresAt.slice(0, 10))}` : ""}`
                        : provider === "linkedin"
                          ? "Post from your LinkedIn profile."
                          : "Needs an Instagram Business or Creator account."}
                </p>
              </div>
              {account?.connected || account?.configured ? (
                account.connected ? (
                  <button
                    type="button"
                    className={secondaryButton}
                    onClick={async () => {
                      if (!confirm(`Disconnect ${label}?`)) return;
                      const r = await disconnectSocialAction({ provider });
                      if (!r.success) return setError(r.error);
                      await load();
                    }}
                  >
                    Disconnect
                  </button>
                ) : (
                  <a href={`/api/mailer/social/connect/${provider}`} className={primaryButton}>
                    <Link2 size={15} /> Connect
                  </a>
                )
              ) : account ? (
                <button type="button" className={secondaryButton} onClick={() => navigate({ name: provider })}>
                  Set up
                </button>
              ) : null}
            </Card>
          );
        })}
      </div>

      {/* Day */}
      <Card className="flex flex-wrap items-end gap-3">
        <Field label="Day" htmlFor="so-date">
          <input id="so-date" type="date" className={inputClasses} value={date} onChange={(e) => setDate(e.target.value || today)} />
        </Field>
        <button type="button" onClick={() => void load()} disabled={loading} className={secondaryButton}>
          {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Refresh
        </button>
        <p className="pb-2 text-xs text-navy-700/60">Drafts appear for anyone with a birthday or work anniversary on this day. Nothing is posted until you click Post now.</p>
      </Card>

      {page ? <LeftOutNote people={page.leftOut} /> : null}

      {loading && !page ? (
        <p className="flex items-center gap-2 text-sm text-navy-700/60">
          <Loader2 size={15} className="animate-spin" /> Preparing drafts…
        </p>
      ) : page && page.posts.length === 0 ? page.leftOut.length ? null : (
        <Card>
          <p className="text-sm text-navy-700/70">Nobody has a birthday or work anniversary on {formatMailerDate(date)}.</p>
        </Card>
      ) : (
        page?.posts.map((post) => <PostCard key={post.id} post={post} connected={connected} onChange={replacePost} />)
      )}

      {page ? <CaptionTemplates settings={page.settings} onSaved={(settings) => setPage((p) => (p ? { ...p, settings } : p))} /> : null}

      <p className="text-xs text-navy-700/55">
        Posts are public and show people&rsquo;s names. Only people who agreed are included.
      </p>
    </div>
  );
}

function PostCard({ post, connected, onChange }: { post: SocialPost; connected: SocialProvider[]; onChange: (post: SocialPost) => void }) {
  const [caption, setCaption] = useState(post.caption);
  const [pick, setPick] = useState<SocialProvider[]>(connected.filter((n) => post.targets[n]?.status !== "posted"));
  const [busy, setBusy] = useState<"save" | "post" | "image" | "status" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const edited = caption.trim() !== post.caption;

  useEffect(() => setCaption(post.caption), [post.caption]);

  async function act<T extends SocialPost>(kind: typeof busy, run: () => Promise<{ success: true; data: T } | { success: false; error: string }>) {
    setBusy(kind);
    setError(null);
    const r = await run().catch(() => ({ success: false as const, error: "Couldn't reach the server. Please try again." }));
    setBusy(null);
    if (!r.success) return setError(r.error);
    onChange(r.data);
  }

  async function postNow() {
    const networks = pick.filter((n) => connected.includes(n));
    if (networks.length === 0) return setError("Choose LinkedIn and/or Instagram.");
    if (edited) {
      setError("Save the caption first.");
      return;
    }
    if (!confirm(`Post this publicly to ${networks.map((n) => LABEL[n]).join(" and ")} now?`)) return;
    await act("post", () => publishSocialPostAction({ id: post.id, networks }));
  }

  const dismissed = post.status === "dismissed";
  return (
    <Card className={cn("grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]", dismissed && "opacity-60")}>
      <div className="space-y-2">
        {post.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.imageUrl} alt={`Card for ${post.celebrantNames.join(", ")}`} className="aspect-square w-full rounded-xl border border-navy-950/10 object-cover" />
        ) : (
          <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-navy-950/[0.04] text-navy-700/50">
            <ImageIcon size={28} />
          </div>
        )}
        {post.status !== "posted" ? (
          <button type="button" onClick={() => void act("image", () => redrawSocialCardAction({ id: post.id }))} disabled={busy !== null} className={cn(secondaryButton, "w-full")}>
            {busy === "image" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} New card image
          </button>
        ) : null}
      </div>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-full px-2 py-0.5 text-xs", post.kind === "birthday" ? "bg-pink-50 text-pink-800" : "bg-teal-50 text-teal-800")}>
            {post.kind === "birthday" ? "Birthday" : "Work anniversary"}
          </span>
          <span className="text-sm font-medium text-navy-950">{post.celebrantNames.join(", ")}</span>
          <span className="ml-auto text-xs capitalize text-navy-700/60">{post.status}</span>
        </div>
        <Field label="Caption" hint={`(${caption.length.toLocaleString("en-IN")}/${CAPTION_MAX.toLocaleString("en-IN")})`} htmlFor={`cap-${post.id}`}>
          <textarea
            id={`cap-${post.id}`}
            rows={7}
            maxLength={CAPTION_MAX}
            className={inputClasses}
            value={caption}
            disabled={post.status === "posted" || dismissed}
            onChange={(e) => setCaption(e.target.value)}
          />
        </Field>
        {edited ? (
          <button type="button" onClick={() => void act("save", () => updateSocialCaptionAction({ id: post.id, caption }))} disabled={busy !== null} className={secondaryButton}>
            {busy === "save" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save caption
          </button>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          {SOCIAL_PROVIDERS.map(({ provider, label }) => {
            const target = post.targets[provider];
            if (target?.status === "posted") {
              return (
                <span key={provider} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800">
                  <CheckCircle2 size={13} /> Posted on {label}
                  {target.url ? (
                    <a href={target.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline">
                      view <ExternalLink size={11} />
                    </a>
                  ) : null}
                </span>
              );
            }
            const can = connected.includes(provider) && !dismissed;
            return (
              <label key={provider} className={cn("inline-flex items-center gap-2 text-sm", !can && "opacity-50")} title={can ? undefined : `Connect ${label} first`}>
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--color-gold-500)]"
                  disabled={!can}
                  checked={can && pick.includes(provider)}
                  onChange={(e) => setPick((p) => (e.target.checked ? [...p, provider] : p.filter((x) => x !== provider)))}
                />
                {label}
                {target?.status === "failed" ? <span className="text-xs text-red-700">(failed — {target.error})</span> : null}
              </label>
            );
          })}
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap gap-2">
          {!dismissed ? (
            <button type="button" onClick={postNow} disabled={busy !== null || connected.length === 0} className={primaryButton}>
              {busy === "post" ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Post now
            </button>
          ) : null}
          {post.status === "draft" ? (
            <button type="button" onClick={() => void act("status", () => setSocialPostStatusAction({ id: post.id, status: "dismissed" }))} disabled={busy !== null} className={secondaryButton}>
              <X size={14} /> Dismiss
            </button>
          ) : null}
          {dismissed ? (
            <button type="button" onClick={() => void act("status", () => setSocialPostStatusAction({ id: post.id, status: "draft" }))} disabled={busy !== null} className={secondaryButton}>
              <Undo2 size={14} /> Restore
            </button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function CaptionTemplates({ settings, onSaved }: { settings: SocialSettings; onSaved: (s: SocialSettings) => void }) {
  const [form, setForm] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(settings);
  return (
    <Card className="space-y-3">
      <p className="font-medium text-navy-950">Caption templates</p>
      <p className="text-xs text-navy-700/60">
        Used for new drafts. Tokens: {SOCIAL_TOKENS.map((t) => `{{${t.token}}}`).join(" ")} — #hashtags work on both networks.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        <Field label="Birthday" htmlFor="so-bday">
          <textarea id="so-bday" rows={7} className={inputClasses} value={form.birthdayCaption} onChange={(e) => setForm({ ...form, birthdayCaption: e.target.value })} />
        </Field>
        <Field label="Work anniversary" htmlFor="so-anniv">
          <textarea id="so-anniv" rows={7} className={inputClasses} value={form.anniversaryCaption} onChange={(e) => setForm({ ...form, anniversaryCaption: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!dirty || busy}
          className={primaryButton}
          onClick={async () => {
            setBusy(true);
            const r = await saveSocialSettingsAction(form).catch(() => ({ success: false as const, error: "Couldn't reach the server." }));
            setBusy(false);
            if (!r.success) return setMessage({ ok: false, text: r.error });
            setForm(r.data);
            onSaved(r.data);
            setMessage({ ok: true, text: "Saved. New drafts use it; edit an existing draft's caption directly." });
          }}
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save templates
        </button>
        {message ? <span className={cn("text-sm", message.ok ? "text-emerald-700" : "text-red-700")}>{message.text}</span> : null}
      </div>
    </Card>
  );
}
