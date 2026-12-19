"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import type { SocialConnectionSummary, SocialProvider } from "@/services/social-connections";
import {
  disconnectSocialAction,
  prepareLinkedInShareAction,
  shareOnSocialAction,
  type PlatformResult,
  type SharePreview,
} from "@/features/linkedin-share/actions";

const LABEL: Record<SocialProvider, string> = { linkedin: "LinkedIn", instagram: "Instagram" };

function daysLeft(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000));
}

/**
 * Share EveryMoment pages to the signed-in user's own LinkedIn and/or
 * Instagram: connect each account once, preview the screenshot, write the
 * caption, tick where to post, confirm.
 */
export function LinkedInSharePanel({
  available,
  connections,
  defaultUrl,
}: {
  available: Record<SocialProvider, boolean>;
  connections: Record<SocialProvider, SocialConnectionSummary | null>;
  defaultUrl: string;
}) {
  const [url, setUrl] = useState(defaultUrl);
  const [preview, setPreview] = useState<SharePreview | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<PlatformResult[] | null>(null);
  const [accounts, setAccounts] = useState(connections);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const isLive = (p: SocialProvider) => Boolean(accounts[p] && !accounts[p]!.expired);
  const [targets, setTargets] = useState<SocialProvider[]>((["linkedin", "instagram"] as const).filter((p) => isLive(p)));
  const connectHref = (p: SocialProvider) => `/api/${p}/connect?returnTo=${encodeURIComponent(`/admin/linkedin?url=${encodeURIComponent(url)}`)}`;
  const anyConnected = isLive("linkedin") || isLive("instagram");

  function runPreview() {
    setError(null);
    setResults(null);
    setConfirming(false);
    startTransition(async () => {
      const res = await prepareLinkedInShareAction(url);
      if (!res.success) {
        setPreview(null);
        setError(res.error);
        return;
      }
      setPreview(res.data);
      setCaption((current) => current || res.data.suggestedCaption);
    });
  }

  function runPost() {
    if (!preview) return;
    setError(null);
    startTransition(async () => {
      const res = await shareOnSocialAction({ url: preview.url, caption, screenshotUrl: preview.screenshotUrl, platforms: targets });
      setConfirming(false);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setResults(res.data.results);
    });
  }

  function runDisconnect(p: SocialProvider) {
    startTransition(async () => {
      const res = await disconnectSocialAction(p);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setAccounts((a) => ({ ...a, [p]: null }));
      setTargets((t) => t.filter((x) => x !== p));
    });
  }

  const instagramBlocked = targets.includes("instagram") && !preview?.screenshotUrl;

  return (
    <div className="space-y-6">
      <div className="divide-y divide-navy-950/10 rounded-2xl border border-navy-950/10 bg-white">
        {(["linkedin", "instagram"] as const).map((p) => {
          const c = accounts[p];
          const remaining = c ? daysLeft(c.expiresAt) : null;
          return (
            <div key={p} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
              <div>
                <p className="font-medium text-navy-950">{LABEL[p]}</p>
                <p className="text-navy-700/60">
                  {!available[p]
                    ? "Not set up on this site yet."
                    : !c
                      ? p === "instagram"
                        ? "Not connected. Needs an Instagram Business or Creator account."
                        : "Not connected."
                      : c.expired
                        ? "Connection expired. Reconnect to keep posting."
                        : `Posting as ${c.displayName ?? "your account"}${remaining !== null ? ` · valid for ${remaining} more day${remaining === 1 ? "" : "s"}` : ""}`}
                </p>
              </div>
              {available[p] ? (
                <span className="flex items-center gap-3">
                  {!c || c.expired ? (
                    <Button asChild size="sm">
                      <a href={connectHref(p)}>{c?.expired ? `Reconnect ${LABEL[p]}` : `Connect ${LABEL[p]}`}</a>
                    </Button>
                  ) : (
                    <>
                      <a href={connectHref(p)} className="text-navy-600 underline-offset-4 hover:underline">
                        Reconnect
                      </a>
                      <button type="button" onClick={() => runDisconnect(p)} disabled={pending} className="text-red-700 underline-offset-4 hover:underline">
                        Disconnect
                      </button>
                    </>
                  )}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      {!anyConnected ? (
        <p className="text-sm text-navy-700/70">
          Connect LinkedIn, Instagram or both. You&apos;ll approve on their site and come straight back. We only post when you press Post, and you
          can disconnect any time.
        </p>
      ) : (
        <>
          <div className="rounded-2xl border border-navy-950/10 bg-white p-5">
            <label htmlFor="share-url" className="text-sm font-medium text-navy-950">
              Page to share
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <input
                id="share-url"
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setPreview(null);
                  setResults(null);
                }}
                className="min-w-0 flex-1 rounded-xl border border-navy-950/15 px-3 py-2 text-sm text-navy-950 outline-none focus:border-navy-600"
                placeholder="https://everymoment.in/…"
              />
              <Button type="button" onClick={runPreview} disabled={pending || !url.trim()}>
                {pending && !preview ? "Taking screenshot…" : preview ? "Preview again" : "Preview"}
              </Button>
            </div>
            <p className="mt-2 text-xs text-navy-700/60">Only pages on the EveryMoment site can be shared. The screenshot takes about 10–20 seconds.</p>
          </div>

          {error ? <p className="rounded-xl border border-red-600/20 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p> : null}

          {preview ? (
            <div className="space-y-5 rounded-2xl border border-navy-950/10 bg-white p-5">
              <div>
                <p className="text-sm font-medium text-navy-950">{preview.title ?? preview.url}</p>
                {preview.description ? <p className="mt-1 text-sm text-navy-700/70">{preview.description}</p> : null}
              </div>

              {preview.screenshotUrl ? (
                <div className="overflow-hidden rounded-xl border border-navy-950/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview.screenshotUrl} alt={`Screenshot of ${preview.title ?? preview.url}`} className="w-full" />
                </div>
              ) : (
                <p className="text-sm text-navy-700/70">
                  {preview.screenshotError ?? "No screenshot available."} LinkedIn will get a link card instead; Instagram needs the screenshot.
                </p>
              )}

              <div>
                <label htmlFor="share-caption" className="text-sm font-medium text-navy-950">
                  Caption
                </label>
                <textarea
                  id="share-caption"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  rows={7}
                  maxLength={2200}
                  className="mt-2 w-full rounded-xl border border-navy-950/15 px-3 py-2 text-sm text-navy-950 outline-none focus:border-navy-600"
                />
                <p className="mt-1 text-xs text-navy-700/60">The page link is added on its own line at the end (on Instagram it isn&apos;t clickable).</p>
              </div>

              <fieldset>
                <legend className="text-sm font-medium text-navy-950">Post to</legend>
                <div className="mt-2 flex flex-wrap gap-5">
                  {(["linkedin", "instagram"] as const).map((p) => (
                    <label key={p} className={`flex items-center gap-2 text-sm ${isLive(p) ? "text-navy-950" : "text-navy-700/40"}`}>
                      <input
                        type="checkbox"
                        disabled={!isLive(p)}
                        checked={targets.includes(p)}
                        onChange={(e) => setTargets((t) => (e.target.checked ? [...t, p] : t.filter((x) => x !== p)))}
                      />
                      {LABEL[p]}
                      {!isLive(p) ? " (not connected)" : ""}
                    </label>
                  ))}
                </div>
                {instagramBlocked ? <p className="mt-2 text-xs text-red-700">Instagram needs the screenshot. Preview again, or untick Instagram.</p> : null}
              </fieldset>

              {results ? (
                <div className="space-y-2">
                  {results.map((r) => (
                    <p
                      key={r.platform}
                      className={`rounded-xl px-4 py-3 text-sm ${r.ok ? "border border-emerald-600/20 bg-emerald-50 text-emerald-800" : "border border-red-600/20 bg-red-50 text-red-800"}`}
                    >
                      {r.ok ? `Posted to ${LABEL[r.platform]}. ` : `${LABEL[r.platform]}: ${r.error}`}
                      {r.ok && r.postUrl ? (
                        <a href={r.postUrl} target="_blank" rel="noreferrer" className="font-medium underline">
                          View the post
                        </a>
                      ) : null}
                    </p>
                  ))}
                </div>
              ) : confirming ? (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-600/20 bg-navy-600/5 px-4 py-3">
                  <span className="text-sm text-navy-950">This posts publicly to your {targets.map((t) => LABEL[t]).join(" and ")} now.</span>
                  <Button type="button" onClick={runPost} disabled={pending || !caption.trim()}>
                    {pending ? "Posting…" : "Yes, post it"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button type="button" onClick={() => setConfirming(true)} disabled={pending || !caption.trim() || !targets.length || instagramBlocked}>
                  Post to {targets.length ? targets.map((t) => LABEL[t]).join(" + ") : "…"}
                </Button>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
