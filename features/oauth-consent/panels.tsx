"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { supabaseBrowser } from "@/lib/supabase/client";
import { GoogleAuthButton } from "@/features/admin/auth/google-auth-button";
import { approveAuthorizationAction, denyAuthorizationAction } from "@/features/oauth-consent/actions";

const input =
  "w-full rounded-lg border border-brand-ink/15 bg-white px-4 py-2.5 text-sm text-brand-ink placeholder:text-brand-ink/40 focus:border-brand-indigo focus:outline-none focus:ring-2 focus:ring-brand-indigo/30";
const primary =
  "flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-coral text-sm font-semibold text-brand-ink transition hover:brightness-110 disabled:opacity-60";

/** EveryMoment's own sign-in (email + password, or Google). Claude never sees any of this. */
export function SignInPanel({ returnPath }: { returnPath: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error: signInError } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    setLoading(false);
    if (signInError) {
      setError(signInError.message.toLowerCase().includes("email not confirmed") ? "Please verify your email first." : "Invalid email or password.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <GoogleAuthButton
        label="Continue with Google"
        redirectTo={`${typeof window !== "undefined" ? window.location.origin : ""}/auth/callback?next=${encodeURIComponent(returnPath)}`}
      />
      <div className="flex items-center gap-3 text-xs uppercase tracking-widest text-brand-ink/40">
        <span className="h-px flex-1 bg-brand-ink/10" />
        or
        <span className="h-px flex-1 bg-brand-ink/10" />
      </div>
      <form onSubmit={onSubmit} className="space-y-3">
        <input className={input} type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input
          className={input}
          type="password"
          autoComplete="current-password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <button type="submit" disabled={loading} className={primary}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Sign in
        </button>
      </form>
    </div>
  );
}

/** "Allow Claude": connects LinkedIn first if needed, then sends Claude its one-time code. */
export function ConsentPanel({
  query,
  clientName,
  account,
  linkedInName,
  instagramName,
  instagramAvailable,
  autoApprove,
}: {
  query: string;
  clientName: string;
  account: string;
  linkedInName: string | null;
  instagramName: string | null;
  instagramAvailable: boolean;
  autoApprove: boolean;
}) {
  const anyConnected = Boolean(linkedInName || instagramName);
  const instagramHref = `/api/instagram/connect?returnTo=${encodeURIComponent(`/oauth/authorize?${query}`)}`;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const started = useRef(false);

  function run(action: typeof approveAuthorizationAction) {
    setError(null);
    start(async () => {
      const res = await action(query);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setLeaving(true);
      window.location.href = res.redirectTo;
    });
  }

  // Coming back from LinkedIn after "Allow & connect LinkedIn": finish without a second click.
  useEffect(() => {
    if (autoApprove && !started.current) {
      started.current = true;
      run(approveAuthorizationAction);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoApprove]);

  if (leaving) {
    return (
      <div className="space-y-3 text-center">
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-indigo" />
        <p className="text-sm text-brand-ink/70">{anyConnected ? "All set. Returning to Claude…" : "Opening LinkedIn…"}</p>
        <p className="text-xs text-brand-ink/50">You can close this tab once Claude says you&apos;re connected.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-brand-ink/80">
        <strong>{clientName}</strong> wants to use your EveryMoment account <strong>{account}</strong>.{" "}
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await supabaseBrowser().auth.signOut();
              router.refresh();
            })
          }
          className="text-brand-indigo underline-offset-4 hover:underline"
        >
          Use a different account
        </button>
      </p>
      <ul className="space-y-2 text-sm text-brand-ink/70">
        <li>• Preview EveryMoment pages for you</li>
        <li>• Post pages to your LinkedIn and Instagram, only after you confirm each post in Claude</li>
      </ul>
      <div className="space-y-1 rounded-xl bg-brand-cream px-4 py-3 text-sm text-brand-ink/80">
        <p>
          LinkedIn: {linkedInName ? <strong>connected ({linkedInName})</strong> : anyConnected ? "not connected" : "you'll approve it on LinkedIn next, then come straight back"}
        </p>
        {instagramAvailable ? (
          <p>
            Instagram:{" "}
            {instagramName ? (
              <strong>connected ({instagramName})</strong>
            ) : (
              <>
                not connected.{" "}
                <a href={instagramHref} className="text-brand-indigo underline-offset-4 hover:underline">
                  Connect Instagram
                </a>{" "}
                <span className="text-brand-ink/50">(Business or Creator account)</span>
              </>
            )}
          </p>
        ) : null}
      </div>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <button type="button" disabled={pending} onClick={() => run(approveAuthorizationAction)} className={primary}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {anyConnected ? "Allow" : "Allow & connect LinkedIn"}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => run(denyAuthorizationAction)}
        className="w-full text-center text-sm text-brand-ink/60 underline-offset-4 hover:underline"
      >
        Cancel
      </button>
    </div>
  );
}
