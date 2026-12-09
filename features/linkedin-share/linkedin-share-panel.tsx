"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import type { SocialConnectionSummary } from "@/services/social-connections";
import {
  disconnectLinkedInAction,
  prepareLinkedInShareAction,
  shareOnLinkedInAction,
  type SharePreview,
} from "@/features/linkedin-share/actions";

function daysLeft(expiresAt: string | null): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000));
}

export function LinkedInSharePanel({
  available,
  connection,
  defaultUrl,
}: {
  available: boolean;
  connection: SocialConnectionSummary | null;
  defaultUrl: string;
}) {
  const [url, setUrl] = useState(defaultUrl);
  const [preview, setPreview] = useState<SharePreview | null>(null);
  const [caption, setCaption] = useState("");
  const [useScreenshot, setUseScreenshot] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [postUrl, setPostUrl] = useState<string | null>(null);
  const [connected, setConnected] = useState(connection);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  const connectHref = `/api/linkedin/connect?returnTo=${encodeURIComponent(`/admin/linkedin?url=${encodeURIComponent(url)}`)}`;

  if (!available) {
    return (
      <div className="rounded-2xl border border-navy-950/10 bg-white p-6 text-sm text-navy-700/70">
        LinkedIn sharing isn&apos;t set up on this site yet. The site owner needs to add the LinkedIn app keys
        (see docs/linkedin-per-user-sharing.md).
      </div>
    );
  }

  if (!connected || connected.expired) {
    return (
      <div className="rounded-2xl border border-navy-950/10 bg-white p-6">
        <h2 className="font-display text-lg text-navy-950">{connected?.expired ? "Reconnect your LinkedIn" : "Connect your LinkedIn"}</h2>
        <p className="mt-2 text-sm text-navy-700/70">
          {connected?.expired
            ? "LinkedIn connections last about two months. Reconnect to keep sharing; it takes a few seconds."
            : "You'll be taken to LinkedIn to allow EveryMoment to post for you, then brought straight back here. We only post when you press Post, and you can disconnect at any time."}
        </p>
        <Button asChild className="mt-5">
          <a href={connectHref}>{connected?.expired ? "Reconnect LinkedIn" : "Connect LinkedIn"}</a>
        </Button>
      </div>
    );
  }

  const remaining = daysLeft(connected.expiresAt);

  function runPreview() {
    setError(null);
    setPostUrl(null);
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
      setUseScreenshot(Boolean(res.data.screenshotUrl));
    });
  }

  function runPost() {
    if (!preview) return;
    setError(null);
    startTransition(async () => {
      const res = await shareOnLinkedInAction({ url: preview.url, caption, screenshotUrl: useScreenshot ? preview.screenshotUrl : null });
      setConfirming(false);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setPostUrl(res.data.postUrl ?? "posted");
    });
  }

  function runDisconnect() {
    startTransition(async () => {
      const res = await disconnectLinkedInAction();
      if (res.success) setConnected(null);
      else setError(res.error);
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-navy-950/10 bg-white px-5 py-4 text-sm">
        <span className="text-navy-950">
          Posting as <strong>{connected.displayName ?? "your LinkedIn profile"}</strong>
          {remaining !== null ? <span className="text-navy-700/60"> · connection valid for {remaining} more day{remaining === 1 ? "" : "s"}</span> : null}
        </span>
        <span className="flex gap-3">
          <a href={connectHref} className="text-navy-600 underline-offset-4 hover:underline">
            Reconnect
          </a>
          <button type="button" onClick={runDisconnect} disabled={pending} className="text-red-700 underline-offset-4 hover:underline">
            Disconnect
          </button>
        </span>
      </div>

      <div className="rounded-2xl border border-navy-950/10 bg-white p-5">
        <label htmlFor="li-url" className="text-sm font-medium text-navy-950">
          Page to share
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            id="li-url"
            type="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setPreview(null);
              setPostUrl(null);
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
            <div>
              <label className="flex items-center gap-2 text-sm text-navy-950">
                <input type="checkbox" checked={useScreenshot} onChange={(e) => setUseScreenshot(e.target.checked)} />
                Post the screenshot (otherwise a link preview card)
              </label>
              {useScreenshot ? (
                <div className="mt-3 overflow-hidden rounded-xl border border-navy-950/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview.screenshotUrl} alt={`Screenshot of ${preview.title ?? preview.url}`} className="w-full" />
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-navy-700/70">
              {preview.screenshotError ?? "No screenshot available."} The post will use a link preview card instead.
            </p>
          )}

          <div>
            <label htmlFor="li-caption" className="text-sm font-medium text-navy-950">
              Caption
            </label>
            <textarea
              id="li-caption"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              rows={7}
              maxLength={2800}
              className="mt-2 w-full rounded-xl border border-navy-950/15 px-3 py-2 text-sm text-navy-950 outline-none focus:border-navy-600"
            />
            <p className="mt-1 text-xs text-navy-700/60">The page link is added on its own line at the end.</p>
          </div>

          {postUrl ? (
            <p className="rounded-xl border border-emerald-600/20 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              Posted to LinkedIn.{" "}
              {postUrl !== "posted" ? (
                <a href={postUrl} target="_blank" rel="noreferrer" className="font-medium underline">
                  View the post
                </a>
              ) : null}
            </p>
          ) : confirming ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-600/20 bg-navy-600/5 px-4 py-3">
              <span className="text-sm text-navy-950">This posts publicly to your LinkedIn profile now.</span>
              <Button type="button" onClick={runPost} disabled={pending || !caption.trim()}>
                {pending ? "Posting…" : "Yes, post it"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={pending}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button type="button" onClick={() => setConfirming(true)} disabled={pending || !caption.trim()}>
              Post to LinkedIn
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}
