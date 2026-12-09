"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { supabaseBrowser } from "@/lib/supabase/client";
import { GoogleAuthButton } from "@/features/admin/auth/google-auth-button";
import { approveClaudeLoginAction } from "@/features/claude-connect/actions";

const input =
  "w-full rounded-lg border border-brand-ink/15 bg-white px-4 py-2.5 text-sm text-brand-ink placeholder:text-brand-ink/40 focus:border-brand-indigo focus:outline-none focus:ring-2 focus:ring-brand-indigo/30";

/** Step 1: EveryMoment's own sign-in (email + password, or Google). Claude never sees any of this. */
export function ClaudeSignIn({ code }: { code: string }) {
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

  const back = `/claude/connect?code=${encodeURIComponent(code)}`;
  return (
    <div className="space-y-5">
      <GoogleAuthButton
        label="Continue with Google"
        redirectTo={`${typeof window !== "undefined" ? window.location.origin : ""}/auth/callback?next=${encodeURIComponent(back)}`}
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
        <button
          type="submit"
          disabled={loading}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-coral text-sm font-semibold text-brand-ink transition hover:brightness-110 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Sign in
        </button>
      </form>
    </div>
  );
}

/** Step 2: confirm this Claude session may act as the signed-in user. */
export function ClaudeApprove({ code, account, linkedInConnected }: { code: string; account: string; linkedInConnected: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-lg font-semibold text-brand-ink">You&apos;re logged in to Claude ✓</p>
        <p className="text-sm text-brand-ink/70">
          Go back to Claude and say <strong>done</strong>. Posts you make from Claude will go to your own LinkedIn.
        </p>
        {!linkedInConnected ? (
          <a
            href="/admin/linkedin"
            className="inline-flex h-11 items-center justify-center rounded-full bg-brand-indigo px-6 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Connect your LinkedIn now
          </a>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-brand-ink/80">
        Signed in as <strong>{account}</strong>.
      </p>
      <div className="rounded-xl bg-brand-cream px-4 py-3 text-center">
        <p className="text-xs uppercase tracking-widest text-brand-ink/50">Code</p>
        <p className="mt-1 font-mono text-2xl font-semibold tracking-[0.2em] text-brand-ink">{code}</p>
      </div>
      <p className="text-sm text-brand-ink/70">
        Only approve if <strong>you</strong> just typed “everymoment login” in Claude and it shows this same code. Claude will then be able to
        preview pages and post to <strong>your</strong> LinkedIn (it always asks you before posting).
      </p>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await approveClaudeLoginAction(code);
            if (res.success) setDone(true);
            else setError(res.error);
          })
        }
        className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-coral text-sm font-semibold text-brand-ink transition hover:brightness-110 disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Approve Claude
      </button>
    </div>
  );
}
